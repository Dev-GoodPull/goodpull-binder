-- =====================================================================
--  GOODPULL BINDER · Esquema de base de datos (Supabase / PostgreSQL)
--  Ejecutar completo en: Supabase → SQL Editor → New query → Run
-- =====================================================================

-- Búsqueda rápida por nombre de carta (en Supabase el esquema "extensions" ya existe)
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- Permisos de la API. Los proyectos nuevos de Supabase (desde mayo 2026) ya no los dan solos:
-- sin esto, la app y el actualizador reciben "permission denied for table".
-- Las restricciones de más abajo (revoke) y RLS siguen limitando lo que cada rol puede hacer.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant select, insert, update, delete on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant usage, select on sequences to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 1. CATÁLOGO (público, lo llena el actualizador diario desde TCGplayer)
-- ---------------------------------------------------------------------

-- Idiomas / categorías de TCGplayer: 3 = Pokémon (inglés), 85 = Pokémon Japan
create table if not exists public.sets (
  group_id        integer primary key,           -- id de TCGplayer
  category_id     integer not null,              -- 3 = EN, 85 = JP
  language        text    not null default 'EN',
  name            text    not null,
  name_es         text,                          -- nombre oficial en español (TCGdex), si existe
  abbreviation    text,
  is_supplemental boolean default false,
  published_on    date,
  modified_on     timestamptz,
  card_count      integer default 0,             -- cartas del set (calculado)
  sealed_count    integer default 0,             -- productos sellados (calculado)
  set_value_usd   numeric(12,2) default 0,       -- 1 copia de cada carta (market)
  updated_at      timestamptz default now()
);
create index if not exists sets_lang_pub on public.sets (language, published_on desc);

create table if not exists public.products (
  product_id  integer primary key,               -- id de TCGplayer
  group_id    integer not null references public.sets(group_id) on delete cascade,
  kind        text    not null check (kind in ('card','sealed')),
  name        text    not null,
  name_es     text,                              -- nombre oficial en español (TCGdex), si existe
  clean_name  text,
  number      text,                              -- "025/165" en cartas
  number_sort integer,                           -- para ordenar 1,2,…,10
  rarity      text,
  card_type   text,                              -- Pokémon / Trainer / Energy
  image_url   text check (image_url is null or image_url ~ '^https://'),
  url         text check (url is null or url ~ '^https://'),  -- página en TCGplayer
  extended    jsonb,                             -- resto de atributos
  updated_at  timestamptz default now()
);
create index if not exists products_group on public.products (group_id, kind, number_sort);
create index if not exists products_name_trgm on public.products using gin (name extensions.gin_trgm_ops);
create index if not exists products_number on public.products (number_sort, group_id) where kind = 'card';
-- Para bases creadas antes de agregar los nombres en español
alter table public.sets     add column if not exists name_es text;
alter table public.products add column if not exists name_es text;
create index if not exists products_name_es_trgm on public.products using gin (name_es extensions.gin_trgm_ops);

-- Precio actual por variante (Normal, Holofoil, Reverse Holofoil, 1st Edition…)
create table if not exists public.prices (
  product_id   integer not null references public.products(product_id) on delete cascade,
  sub_type     text    not null,
  market_usd   numeric(12,2),
  low_usd      numeric(12,2),
  mid_usd      numeric(12,2),
  high_usd     numeric(12,2),
  direct_low_usd numeric(12,2),
  updated_on   date not null default current_date,
  primary key (product_id, sub_type)
);

-- Historial diario SOLO de lo que algún usuario tiene o desea (mantiene la BD liviana)
create table if not exists public.price_history (
  product_id integer not null,
  sub_type   text    not null,
  day        date    not null,
  market_usd numeric(12,2),
  primary key (product_id, sub_type, day)
);

-- Dólar observado (CLP por 1 USD)
create table if not exists public.fx_rates (
  day      date primary key,
  usd_clp  numeric(10,2) not null,
  source   text
);

-- Precio en Chile por idioma (fuente: TCGMatch). Referencia de mercado en CLP.
create table if not exists public.prices_cl (
  product_id  integer not null references public.products(product_id) on delete cascade,
  language    text    not null,                 -- ES, EN, PT, JP…
  source      text    not null default 'tcgmatch',
  min_clp     integer,
  market_clp  integer,
  max_clp     integer,
  source_url  text check (source_url is null or source_url ~ '^https://'),  -- ficha de la carta en TCGMatch
  updated_on  date    not null default current_date,
  primary key (product_id, language, source)
);

-- ---------------------------------------------------------------------
-- 2. DATOS DE CADA USUARIO (privados, protegidos con RLS)
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 60),
  currency     text default 'CLP' check (currency in ('CLP','USD')),
  price_source text not null default 'cl' check (price_source in ('cl','usd')), -- 'cl' = precio Chile si existe; 'usd' = TCGplayer
  plan         text not null default 'free' check (plan in ('free','pro')),  -- lo cambia SOLO el sistema de pagos
  plan_until   timestamptz,
  notify_price boolean not null default true,    -- alertas de precio de la lista de deseos (Pro)
  notify_drops boolean not null default false,   -- novedades de drops GoodPull: solo si el usuario las activa
  created_at   timestamptz default now()
);
alter table public.profiles add column if not exists notify_price boolean not null default true;
alter table public.profiles add column if not exists notify_drops boolean not null default false;
-- Vitrina: datos opcionales de contacto que salen en el PDF (Pro) y el ajuste general de precios
alter table public.profiles add column if not exists seller_alias text check (char_length(seller_alias) <= 40);
alter table public.profiles add column if not exists seller_instagram text check (seller_instagram ~ '^[A-Za-z0-9._]{1,30}$');
alter table public.profiles add column if not exists seller_whatsapp text check (seller_whatsapp ~ '^\+?[0-9 ]{6,20}$');
alter table public.profiles add column if not exists showcase_pct integer not null default 100 check (showcase_pct between 10 and 300);
alter table public.profiles add column if not exists showcase_round integer not null default 0 check (showcase_round in (0, 100, 500, 1000, 5000));
-- Vitrina, "Busco": cuánto pagas por las cartas que buscas, como % de la referencia (Pro)
alter table public.profiles add column if not exists want_pct integer not null default 100 check (want_pct between 10 and 300);
-- Vitrina pública (link para compartir): apagada por defecto. El nombre del link es único (ej. binder.goodpull.cl/v/edutcg).
-- showcase_snapshot: lo que muestra la página (cartas, precios, fotos), lo escribe la app al cambiar la vitrina.
alter table public.profiles add column if not exists showcase_public boolean not null default false;
alter table public.profiles add column if not exists showcase_slug text check (showcase_slug ~ '^[a-z0-9][a-z0-9_-]{2,29}$');
alter table public.profiles add column if not exists showcase_snapshot jsonb check (showcase_snapshot is null or octet_length(showcase_snapshot::text) < 300000);
alter table public.profiles add column if not exists showcase_updated_at timestamptz;
create unique index if not exists profiles_showcase_slug on public.profiles (lower(showcase_slug));

create table if not exists public.purchases (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day         date not null default current_date check (day between '1996-01-01' and current_date + 1),
  store       text check (char_length(store) <= 120),        -- tienda / vendedor
  description text check (char_length(description) <= 200),  -- "Booster box Surging Sparks"
  total_clp   integer not null default 0 check (total_clp between 0 and 1000000000),
  notes       text check (char_length(notes) <= 1000),
  created_at  timestamptz default now(),
  unique (id, user_id)
);
create index if not exists purchases_user on public.purchases (user_id, day desc);

-- Cada carta o producto sellado que tienes
create table if not exists public.collection_items (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id       integer references public.products(product_id),  -- vacío = producto propio (custom_name)
  custom_name      text check (char_length(custom_name) between 1 and 120),  -- producto sellado que no está en el catálogo
  sub_type         text    not null default 'Normal' check (char_length(sub_type) <= 40),
  condition        text    not null default 'NM' check (condition in ('NM','LP','MP','HP','DMG')),
  language         text    not null default 'EN' check (language ~ '^[A-Z]{2}$'),
  graded           text check (char_length(graded) <= 40),     -- "PSA 10" (opcional)
  quantity         integer not null default 1 check (quantity between 0 and 100000),
  -- sellado = lo guardas cerrado · pendiente = decides después · abierto = ya lo abriste (deja de sumar valor)
  sealed_status    text check (sealed_status in ('sellado','abierto','pendiente')),
  opened_at        timestamptz,                                -- cuándo lo abriste
  cards_pending    boolean not null default false,             -- abierto, con cartas por registrar
  hit_product_id   integer references public.products(product_id),  -- mejor carta que salió ("¡Good pull!")
  hit_sub_type     text check (char_length(hit_sub_type) <= 40),
  purchase_id      uuid,
  price_paid_clp   integer check (price_paid_clp between 0 and 1000000000),   -- costo unitario (si compraste suelta)
  manual_price_clp integer check (manual_price_clp between 0 and 1000000000), -- precio propio
  notes            text check (char_length(notes) <= 1000),
  created_at       timestamptz default now(),
  updated_at       timestamptz default now(),
  -- la compra asociada debe ser del mismo usuario
  foreign key (purchase_id, user_id) references public.purchases (id, user_id) on delete set null (purchase_id),
  constraint item_has_product check (product_id is not null or custom_name is not null)
);
-- Bases creadas con una versión anterior del esquema
alter table public.collection_items alter column product_id drop not null;
alter table public.collection_items add column if not exists custom_name text check (char_length(custom_name) between 1 and 120);
alter table public.collection_items add column if not exists opened_at timestamptz;
alter table public.collection_items add column if not exists cards_pending boolean not null default false;
alter table public.collection_items add column if not exists hit_product_id integer references public.products(product_id);
alter table public.collection_items add column if not exists hit_sub_type text check (char_length(hit_sub_type) <= 40);
-- Vitrina: cuántas copias ofreces (0 = no está en vitrina) y tu precio (vacío = referencia con tu ajuste general; editar es Pro)
alter table public.collection_items add column if not exists showcase_qty integer not null default 0 check (showcase_qty between 0 and 100000);
alter table public.collection_items add column if not exists showcase_price_clp integer check (showcase_price_clp between 0 and 1000000000);
create index if not exists items_showcase on public.collection_items (user_id) where showcase_qty > 0;
alter table public.collection_items drop constraint if exists collection_items_sealed_status_check;
alter table public.collection_items add constraint collection_items_sealed_status_check check (sealed_status in ('sellado','abierto','pendiente'));
do $$ begin
  alter table public.collection_items add constraint item_has_product check (product_id is not null or custom_name is not null);
exception when duplicate_object then null; end $$;
create index if not exists items_user on public.collection_items (user_id);
create index if not exists items_product on public.collection_items (product_id);

create table if not exists public.wishlist (
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id       integer not null references public.products(product_id),
  sub_type         text not null default 'Normal' check (char_length(sub_type) <= 40),
  target_price_clp integer check (target_price_clp between 0 and 1000000000),
  alerted_at       timestamptz,                  -- última alerta enviada (se reinicia si el precio vuelve a subir)
  created_at       timestamptz default now(),
  primary key (user_id, product_id, sub_type)
);
alter table public.wishlist add column if not exists alerted_at timestamptz;
-- Vitrina, "Busco": lo que pagas por esta carta (precio propio, Pro). Vacío = referencia (o tu % de Busco)
alter table public.wishlist add column if not exists offer_price_clp integer check (offer_price_clp between 0 and 1000000000);


-- Cartas y productos vendidos
create table if not exists public.sales (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  product_id      integer references public.products(product_id),  -- vacío = producto propio (custom_name)
  custom_name     text check (char_length(custom_name) between 1 and 120),
  sub_type        text    not null default 'Normal' check (char_length(sub_type) <= 40),
  condition       text    not null default 'NM' check (condition in ('NM','LP','MP','HP','DMG')),
  language        text    not null default 'EN' check (language ~ '^[A-Z]{2}$'),
  graded          text check (char_length(graded) <= 40),
  quantity        integer not null default 1 check (quantity between 1 and 100000),
  day             date    not null default current_date check (day between '1996-01-01' and current_date + 1),
  price_clp       integer not null check (price_clp between 0 and 1000000000),  -- total recibido
  fees_clp        integer not null default 0 check (fees_clp between 0 and 1000000000),
  cost_clp        integer check (cost_clp between 0 and 1000000000),     -- costo unitario al vender
  market_clp      integer check (market_clp between 0 and 1000000000),   -- mercado unitario al vender
  purchase_id     uuid,
  channel         text check (char_length(channel) <= 120),  -- TCGMatch, Marketplace, en persona…
  buyer           text check (char_length(buyer) <= 120),
  notes           text check (char_length(notes) <= 1000),
  created_at      timestamptz default now(),
  foreign key (purchase_id, user_id) references public.purchases (id, user_id) on delete set null (purchase_id)
,
  constraint sale_has_product check (product_id is not null or custom_name is not null)
);
alter table public.sales alter column product_id drop not null;
alter table public.sales add column if not exists custom_name text check (char_length(custom_name) between 1 and 120);
do $$ begin
  alter table public.sales add constraint sale_has_product check (product_id is not null or custom_name is not null);
exception when duplicate_object then null; end $$;
create index if not exists sales_user on public.sales (user_id, day desc);

-- Valor del portafolio día a día (para el gráfico)
create table if not exists public.portfolio_snapshots (
  user_id      uuid not null references auth.users(id) on delete cascade,
  day          date not null,
  value_clp    integer not null,
  invested_clp integer not null,
  cards        integer not null,
  sealed       integer not null,
  sold_clp     integer not null default 0,     -- neto recibido por ventas hasta ese día
  primary key (user_id, day)
);

-- ---------------------------------------------------------------------
-- 3. SEGURIDAD (Row Level Security)
-- ---------------------------------------------------------------------
alter table public.sets                enable row level security;
alter table public.products            enable row level security;
alter table public.prices              enable row level security;
alter table public.price_history       enable row level security;
alter table public.fx_rates            enable row level security;
alter table public.prices_cl           enable row level security;
alter table public.profiles            enable row level security;
alter table public.purchases           enable row level security;
alter table public.collection_items    enable row level security;
alter table public.wishlist            enable row level security;
alter table public.sales               enable row level security;
alter table public.portfolio_snapshots enable row level security;

-- Catálogo: lectura para todos (el actualizador escribe con la service key, que ignora RLS)
do $$ begin
  create policy "catalogo lectura" on public.sets          for select using (true);
  create policy "catalogo lectura" on public.products      for select using (true);
  create policy "catalogo lectura" on public.prices        for select using (true);
  create policy "catalogo lectura" on public.price_history for select using (true);
  create policy "catalogo lectura" on public.fx_rates      for select using (true);
  create policy "catalogo lectura" on public.prices_cl     for select using (true);
exception when duplicate_object then null; end $$;

-- Datos personales: cada usuario solo ve y edita lo suyo
do $$ begin
  create policy "propio lectura" on public.profiles    for select using (id = auth.uid());
  create policy "propio edicion" on public.profiles    for update using (id = auth.uid()) with check (id = auth.uid());
  create policy "propio" on public.purchases           for all using (user_id = auth.uid()) with check (user_id = auth.uid());
  create policy "propio" on public.collection_items    for all using (user_id = auth.uid()) with check (user_id = auth.uid());
  create policy "propio" on public.wishlist            for all using (user_id = auth.uid()) with check (user_id = auth.uid());
  create policy "propio" on public.sales               for all using (user_id = auth.uid()) with check (user_id = auth.uid());
  create policy "propio" on public.portfolio_snapshots for select using (user_id = auth.uid());
exception when duplicate_object then null; end $$;

-- Crear perfil automáticamente al registrarse
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(new.email, '@', 1))
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 4. VISTAS Y FUNCIONES QUE USA LA APP
-- ---------------------------------------------------------------------

-- Precio de referencia de un producto: la variante "principal" (market)
create or replace view public.product_price with (security_invoker = true) as
select distinct on (p.product_id)
  p.product_id, pr.sub_type, pr.market_usd, pr.updated_on
from public.products p
join public.prices pr on pr.product_id = p.product_id and pr.market_usd is not null
order by p.product_id,
  case pr.sub_type when 'Normal' then 1 when 'Holofoil' then 2 when '1st Edition Holofoil' then 3
                   when 'Unlimited Holofoil' then 4 when 'Reverse Holofoil' then 9 else 5 end;

create or replace function public.latest_usd_clp() returns numeric
language sql stable set search_path = public as $$
  select usd_clp from public.fx_rates order by day desc limit 1
$$;

-- Clave de carta = número normalizado + nombre base (igual que app/src/lib/catalog.js → cardKey).
-- Las versiones que TCGplayer vende aparte (Poké Ball, Master Ball, sellos…) comparten número y nombre base;
-- en los kits dos cartas distintas comparten número, por eso también cuenta el nombre.
create or replace function public.card_key(num text, nm text, pid integer) returns text
language sql immutable set search_path = public as $$
  select case when num is null or num = '' then 'p' || pid else
    regexp_replace(lower(replace(num, ' ', '')), '(^|/)([a-z]*)0+([0-9])', '\1\2\3', 'g') || '|' ||
    lower(btrim(regexp_replace(regexp_replace(
      regexp_replace(coalesce(nm, ''), '\s+-\s+[A-Za-z]*\d+[A-Za-z]?(/[A-Za-z]*\d+[A-Za-z]?)?(?=\s*($|[(\[]))', ''),
      '(\s*(\([^()]*\)|\[[^]]*\]))+\s*$', ''), '\s{2,}', ' ', 'g')))
  end
$$;

-- Progreso de cada set para el usuario actual (set básico = 1 copia de cada carta)
create or replace function public.my_set_progress()
returns table (group_id integer, owned_cards integer, owned_value_usd numeric)
language sql stable security invoker set search_path = public as $$
  select p.group_id,
         count(distinct public.card_key(p.number, p.name, p.product_id))::int as owned_cards,
         coalesce(sum(ci.quantity * coalesce(pr.market_usd, 0)), 0) as owned_value_usd
  from public.collection_items ci
  join public.products p on p.product_id = ci.product_id and p.kind = 'card'
  left join public.prices pr on pr.product_id = ci.product_id and pr.sub_type = ci.sub_type
  where ci.user_id = auth.uid() and ci.quantity > 0
  group by p.group_id
$$;

-- Valor unitario en CLP de una carta que tienes:
-- 1) tu precio propio  2) precio Chile (TCGMatch) en el idioma de tu copia, ajustado por variante
-- 3) TCGplayer × dólar
create or replace function public.item_value_clp(
  pid integer, sub text, lang text, manual integer, src text, fx numeric
) returns numeric language sql stable set search_path = public as $$
  select coalesce(
    manual::numeric,
    case when src = 'cl' then (
      select cl.market_clp * coalesce(
        (select pr.market_usd from public.prices pr where pr.product_id = pid and pr.sub_type = sub)
          / nullif((select pp.market_usd from public.product_price pp where pp.product_id = pid), 0),
        1)
      from public.prices_cl cl
      where cl.product_id = pid and cl.language = coalesce(lang, 'EN') and cl.market_clp is not null
      order by cl.updated_on desc limit 1
    ) end,
    (select pr.market_usd from public.prices pr where pr.product_id = pid and pr.sub_type = sub) * fx,
    0)
$$;

-- Valor unitario de un registro de tu colección: abierto = 0 (ya no es un producto sellado);
-- producto propio (sin catálogo) = tu precio o lo que pagaste; el resto, item_value_clp.
create or replace function public.row_value_clp(
  pid integer, sub text, lang text, manual integer, paid integer, status text, src text, fx numeric
) returns numeric language sql stable set search_path = public as $$
  select case
    when status = 'abierto' then 0
    when pid is null then coalesce(manual, paid, 0)::numeric
    else public.item_value_clp(pid, sub, lang, manual, src, fx) end
$$;

-- Resumen del portafolio del usuario actual
create or replace function public.my_portfolio()
returns table (value_clp numeric, invested_clp numeric, sold_clp numeric, cards integer, sealed integer, usd_clp numeric)
language sql stable security invoker set search_path = public as $$
  with fx as (select coalesce(public.latest_usd_clp(), 950) as r,
                     coalesce((select price_source from public.profiles where id = auth.uid()), 'cl') as src),
  items as (
    select ci.*, case when ci.sealed_status = 'abierto' then 'opened' else coalesce(p.kind, 'sealed') end as kind,
           public.row_value_clp(ci.product_id, ci.sub_type, ci.language, ci.manual_price_clp, ci.price_paid_clp, ci.sealed_status,
                                (select src from fx), (select r from fx)) as unit_clp
    from public.collection_items ci
    left join public.products p on p.product_id = ci.product_id
    where ci.user_id = auth.uid() and ci.quantity > 0
  ),
  s as (
    select coalesce(sum(price_clp - fees_clp), 0) as net,
           coalesce(sum(case when purchase_id is null then quantity * coalesce(cost_clp, 0) else 0 end), 0) as loose_cost
    from public.sales where user_id = auth.uid()
  )
  select
    coalesce(sum(i.quantity * i.unit_clp), 0),
    coalesce((select sum(total_clp) from public.purchases where user_id = auth.uid()), 0)
      + coalesce(sum(case when i.purchase_id is null then i.quantity * coalesce(i.price_paid_clp, 0) else 0 end), 0)
      + max(s.loose_cost),
    max(s.net),
    coalesce(sum(case when i.kind = 'card' then i.quantity else 0 end), 0)::int,
    coalesce(sum(case when i.kind = 'sealed' then i.quantity else 0 end), 0)::int,
    max(fx.r)
  from fx cross join s left join items i on true
$$;

-- La ejecuta el actualizador cada día: guarda historial y foto del portafolio de cada usuario
create or replace function public.daily_snapshot() returns void
language plpgsql security definer set search_path = public as $$
declare r numeric := coalesce(public.latest_usd_clp(), 950);
begin
  -- Historial: solo cuando el precio CAMBIA (el gráfico mantiene el último valor entre cambios).
  -- Y solo de lo que algún usuario tiene o desea.
  insert into public.price_history (product_id, sub_type, day, market_usd)
  select pr.product_id, pr.sub_type, current_date, pr.market_usd
  from public.prices pr
  left join lateral (
    select h.market_usd from public.price_history h
    where h.product_id = pr.product_id and h.sub_type = pr.sub_type and h.day < current_date
    order by h.day desc limit 1
  ) last on true
  where pr.market_usd is not null
    and (last.market_usd is null or last.market_usd <> pr.market_usd)
    and (exists (select 1 from public.collection_items ci where ci.product_id = pr.product_id)
      or exists (select 1 from public.wishlist w where w.product_id = pr.product_id))
  on conflict (product_id, sub_type, day) do update set market_usd = excluded.market_usd;

  -- Mantener la base de datos liviana: historial de hasta 2 años, conservando el último valor anterior
  delete from public.price_history h where h.day < current_date - 730
    and exists (select 1 from public.price_history n where n.product_id = h.product_id and n.sub_type = h.sub_type
                and n.day > h.day and n.day <= current_date - 730);

  insert into public.portfolio_snapshots (user_id, day, value_clp, invested_clp, cards, sealed, sold_clp)
  -- El gráfico del portafolio es de Pro: solo se calcula para usuarios Pro (ahorra ~90% del trabajo)
  with u as (
    select id as user_id from public.profiles
    where plan = 'pro' and (plan_until is null or plan_until > now())
  ),
  it as (
    select ci.user_id,
      sum(ci.quantity * public.row_value_clp(ci.product_id, ci.sub_type, ci.language, ci.manual_price_clp, ci.price_paid_clp,
            ci.sealed_status, coalesce(pf.price_source, 'cl'), r)) as value,
      sum(case when ci.purchase_id is null then ci.quantity * coalesce(ci.price_paid_clp,0) else 0 end) as loose,
      sum(case when p.kind='card' then ci.quantity else 0 end) as cards,
      sum(case when coalesce(p.kind, 'sealed')='sealed' and ci.sealed_status is distinct from 'abierto' then ci.quantity else 0 end) as sealed
    from public.collection_items ci
    join u on u.user_id = ci.user_id
    left join public.products p on p.product_id = ci.product_id
    left join public.profiles pf on pf.id = ci.user_id
    where ci.quantity > 0
    group by ci.user_id
  ),
  sa as (
    select user_id, sum(price_clp - fees_clp) as net,
           sum(case when purchase_id is null then quantity * coalesce(cost_clp,0) else 0 end) as loose_cost
    from public.sales group by user_id
  ),
  pu as (select user_id, sum(total_clp) as total from public.purchases group by user_id)
  select u.user_id, current_date,
    coalesce(it.value, 0)::int,
    (coalesce(pu.total, 0) + coalesce(it.loose, 0) + coalesce(sa.loose_cost, 0))::int,
    coalesce(it.cards, 0)::int, coalesce(it.sealed, 0)::int, coalesce(sa.net, 0)::int
  from u
  left join it on it.user_id = u.user_id
  left join sa on sa.user_id = u.user_id
  left join pu on pu.user_id = u.user_id
  on conflict (user_id, day) do update
    set value_clp = excluded.value_clp, invested_clp = excluded.invested_clp,
        cards = excluded.cards, sealed = excluded.sealed, sold_clp = excluded.sold_clp;
end $$;

-- Recalcula conteos y valor de cada set (lo llama el actualizador).
-- Una "carta" = número + nombre base dentro del set (ver card_key): las versiones que TCGplayer vende como producto aparte
-- (Poké Ball, Master Ball, Love Ball, patrón de Energía…) no suman cartas nuevas.

create or replace function public.refresh_set_stats() returns void
language sql security definer set search_path = public as $$
  with cards as (
    select p.group_id, p.product_id, p.name, public.card_key(p.number, p.name, p.product_id) as k
    from public.products p where p.kind = 'card'
  ),
  base as (   -- la versión principal de cada carta: la que no tiene variante entre paréntesis
    select distinct on (group_id, k) group_id, k, product_id
    from cards order by group_id, k, (name ~ '\([^)]*\)\s*$'), length(name), product_id
  ),
  c as (
    select b.group_id, count(*) as cards, sum(pp.market_usd) as value
    from base b left join public.product_price pp on pp.product_id = b.product_id
    group by b.group_id
  ),
  t as (
    select group_id, count(*) filter (where kind = 'sealed') as sealed from public.products group by group_id
  )
  update public.sets s set
    card_count    = coalesce(c.cards, 0),
    sealed_count  = coalesce(t.sealed, 0),
    set_value_usd = coalesce(c.value, 0),
    updated_at    = now()
  from t left join c on c.group_id = t.group_id
  where t.group_id = s.group_id
$$;

-- Eliminar la cuenta desde la app (obligatorio para App Store, regla 5.1.1)
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  delete from auth.users where id = auth.uid();   -- borra en cascada todos sus datos
end $$;
-- Si el archivo se vuelve a correr en un proyecto donde las tablas ya existían sin permisos,
-- se los damos aquí; las restricciones que siguen vuelven a aplicarse después.
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.daily_snapshot() from public, anon, authenticated;
revoke all on function public.refresh_set_stats() from public, anon, authenticated;

-- Perfiles: el usuario solo puede LEER su perfil y EDITAR nombre, moneda y fuente de precios.
-- Nunca puede crearlo, borrarlo ni tocar su plan (el perfil lo crea el trigger; el plan, el sistema de pagos).
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, currency, price_source, notify_price, notify_drops, seller_alias, seller_instagram, seller_whatsapp, showcase_pct, showcase_round, want_pct, showcase_public, showcase_slug, showcase_snapshot, showcase_updated_at) on public.profiles to authenticated;

-- Tablas de sistema: nadie escribe desde la app (el actualizador usa la service key)
revoke insert, update, delete, truncate on public.sets, public.products, public.prices, public.prices_cl,
  public.price_history, public.fx_rates, public.portfolio_snapshots from anon, authenticated;
-- Los anónimos no tienen nada que hacer con datos de usuarios
revoke all on public.purchases, public.collection_items, public.wishlist, public.sales, public.portfolio_snapshots from anon;
revoke truncate, references, trigger on public.purchases, public.collection_items, public.wishlist, public.sales from authenticated;

-- ---------------------------------------------------------------------
-- 5. PLANES (gratis / Pro)
-- ---------------------------------------------------------------------
-- Interna (no accesible desde la app): ¿este usuario es Pro?
create or replace function public.user_is_pro(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = uid and plan = 'pro' and (plan_until is null or plan_until > now())
  )
$$;
revoke all on function public.user_is_pro(uuid) from public, anon, authenticated;

-- Para la app y las políticas: solo responde sobre el usuario que pregunta
create or replace function public.is_pro() returns boolean
language sql stable security definer set search_path = public as $$
  select public.user_is_pro(auth.uid())
$$;

-- Ajustes generales (límites del plan gratis, avisos). Se cambian aquí o en Supabase → Table Editor → app_settings.
-- Mantener igual que goodpull.config.json (la app muestra esos números).
create table if not exists public.app_settings (
  key   text primary key,
  value integer not null
);
insert into public.app_settings(key, value) values
  ('free_purchases', 10), ('free_sales', 10), ('free_scans_trial', 3), ('free_showcase', 10),
  ('drop_push_per_week', 3), ('db_limit_mb', 8192), ('free_pdfs_month', 2)
on conflict (key) do nothing;
alter table public.app_settings enable row level security;
do $$ begin create policy "ajustes lectura" on public.app_settings for select using (true);
exception when duplicate_object then null; end $$;
revoke insert, update, delete, truncate on public.app_settings from anon, authenticated;

create or replace function public.setting(k text) returns integer
language sql stable security definer set search_path = public as $$
  select value from public.app_settings where key = k
$$;

-- Límite del plan gratis para una tabla (null = sin límite)
create or replace function public.plan_limit(what text) returns integer
language sql stable security definer set search_path = public as $$
  select case what when 'purchases' then public.setting('free_purchases')
                   when 'sales' then public.setting('free_sales') else null end
$$;

-- Bloquea en el servidor lo que el plan gratis no permite (así no se puede saltar desde la app)
create or replace function public.enforce_plan_limits() returns trigger
language plpgsql security definer set search_path = public as $$
declare n integer; lim integer := public.plan_limit(tg_table_name);
begin
  if lim is null or public.user_is_pro(new.user_id) then return new; end if;
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name) into n using new.user_id;
  if n >= lim then
    raise exception 'PLAN_LIMIT: el plan gratis permite % registros en %', lim, tg_table_name
      using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists limit_purchases on public.purchases;
create trigger limit_purchases before insert on public.purchases
  for each row execute function public.enforce_plan_limits();
drop trigger if exists limit_sales on public.sales;
create trigger limit_sales before insert on public.sales
  for each row execute function public.enforce_plan_limits();

-- Vitrina, "Busco": el precio propio que pagas por una carta es de Pro
create or replace function public.enforce_want_price() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.offer_price_clp is not null
     and (tg_op = 'INSERT' or new.offer_price_clp is distinct from old.offer_price_clp)
     and not public.user_is_pro(new.user_id) then
    raise exception 'PLAN_LIMIT: Tu precio en Busco es parte de Pro';
  end if;
  return new;
end $$;
revoke all on function public.enforce_want_price() from public, anon, authenticated;
drop trigger if exists want_price_rules on public.wishlist;
create trigger want_price_rules before insert or update on public.wishlist
  for each row execute function public.enforce_want_price();

-- Vitrina: nunca ofreces más copias de las que tienes; el plan gratis tiene hasta free_showcase cartas en vitrina
-- y el precio propio por carta es de Pro (al vencer Pro no se borra nada: se vuelve al precio de referencia en la app)
create or replace function public.enforce_showcase() returns trigger
language plpgsql security definer set search_path = public as $$
declare n integer; lim integer;
begin
  new.showcase_qty := least(coalesce(new.showcase_qty, 0), greatest(new.quantity, 0));
  if public.user_is_pro(new.user_id) then return new; end if;
  if new.showcase_qty > 0 and (tg_op = 'INSERT' or coalesce(old.showcase_qty, 0) = 0) then
    lim := coalesce(public.setting('free_showcase'), 10);
    select count(*) into n from public.collection_items
      where user_id = new.user_id and showcase_qty > 0 and id is distinct from new.id;
    if n >= lim then
      raise exception 'PLAN_LIMIT: el plan gratis permite % cartas en la vitrina', lim using errcode = 'P0001';
    end if;
  end if;
  if new.showcase_price_clp is not null and (tg_op = 'INSERT' or new.showcase_price_clp is distinct from old.showcase_price_clp) then
    raise exception 'PLAN_LIMIT: poner tu propio precio en la vitrina es de Pro' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.enforce_showcase() from public, anon, authenticated;
drop trigger if exists showcase_rules on public.collection_items;
create trigger showcase_rules before insert or update on public.collection_items
  for each row execute function public.enforce_showcase();

-- El historial de precios y del portafolio es solo para Pro
drop policy if exists "catalogo lectura" on public.price_history;
drop policy if exists "historial pro" on public.price_history;
create policy "historial pro" on public.price_history for select using (public.is_pro());
drop policy if exists "propio" on public.portfolio_snapshots;
drop policy if exists "propio pro" on public.portfolio_snapshots;
create policy "propio pro" on public.portfolio_snapshots for select using (user_id = auth.uid() and public.is_pro());

-- Activa o desactiva Pro (la usa el webhook de pagos con la service key)
create or replace function public.set_plan(uid uuid, new_plan text, until timestamptz) returns void
language sql security definer set search_path = public as $$
  update public.profiles set plan = new_plan, plan_until = until where id = uid
$$;
revoke all on function public.set_plan(uuid, text, timestamptz) from public, anon, authenticated;

-- Funciones de trigger: no se llaman desde la app
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.enforce_plan_limits() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. ESCÁNER, NOTIFICACIONES, DROPS Y MANTENCIÓN
-- ---------------------------------------------------------------------

-- Escaneos (contados en el servidor: no se reinician borrando la app).
-- El escáner es de Pro. El plan gratis tiene free_scans_trial escaneos de prueba EN TOTAL: se guardan en la fila
-- con month = 1970-01-01 (no se renuevan). Los de Pro se cuentan por mes (solo para estadísticas).
create table if not exists public.scan_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  month   date not null,
  count   integer not null default 0,
  primary key (user_id, month)
);
alter table public.scan_usage enable row level security;
do $$ begin create policy "propio" on public.scan_usage for select using (user_id = auth.uid());
exception when duplicate_object then null; end $$;
revoke insert, update, delete, truncate on public.scan_usage from anon, authenticated;
revoke all on public.scan_usage from anon;

-- Registra un escaneo. Devuelve si está permitido, cuántos usó y el límite (null = ilimitado, Pro).
-- consumir = false solo consulta.
create or replace function public.register_scan(consumir boolean default true)
returns table (allowed boolean, used integer, scan_limit integer)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); trial constant date := '1970-01-01'; m date := date_trunc('month', now())::date;
        lim integer; n integer;
begin
  if uid is null then raise exception 'No autenticado'; end if;
  select coalesce(count, 0) into n from public.scan_usage where user_id = uid and month = trial;
  n := coalesce(n, 0);
  if public.user_is_pro(uid) then
    if consumir then
      insert into public.scan_usage as su (user_id, month, count) values (uid, m, 1)
      on conflict (user_id, month) do update set count = su.count + 1;
    end if;
    return query select true, n, null::integer; return;
  end if;
  lim := coalesce(public.setting('free_scans_trial'), 3);
  if n >= lim then return query select false, n, lim; return; end if;
  if consumir then
    -- Atómico: solo suma si sigue bajo el límite (dos escaneos simultáneos no pueden pasarse)
    insert into public.scan_usage as su (user_id, month, count) values (uid, trial, 1)
    on conflict (user_id, month) do update set count = su.count + 1 where su.count < lim
    returning su.count into n;
    if n is null then
      select count into n from public.scan_usage where user_id = uid and month = trial;
      return query select false, n, lim; return;
    end if;
  end if;
  return query select true, n, lim;
end $$;
revoke all on function public.register_scan(boolean) from public, anon;
grant execute on function public.register_scan(boolean) to authenticated;

-- Vitrina pública: reglas al guardar (plan gratis: máximo free_showcase cartas en la página;
-- nombres de link reservados no se pueden usar)
create or replace function public.enforce_public_showcase() returns trigger
language plpgsql security definer set search_path = public as $$
declare lim integer;
begin
  if new.showcase_slug is not null then
    new.showcase_slug := lower(new.showcase_slug);
    if new.showcase_slug in ('admin', 'goodpull', 'binder', 'soporte', 'legal', 'api', 'img', 'v', 'www', 'app') then
      raise exception 'Ese nombre de link está reservado';
    end if;
  end if;
  if new.showcase_public and new.showcase_slug is null then
    raise exception 'Elige un nombre para tu link antes de publicarlo';
  end if;
  if new.showcase_snapshot is distinct from old.showcase_snapshot and new.showcase_snapshot is not null then
    if jsonb_typeof(new.showcase_snapshot) <> 'object' then raise exception 'Vitrina inválida'; end if;
    lim := coalesce(public.setting('free_showcase'), 10);
    if not public.user_is_pro(new.id)
       and coalesce(jsonb_array_length(new.showcase_snapshot -> 'offer'), 0) > lim then
      raise exception 'PLAN_LIMIT: La vitrina gratis muestra hasta % cartas', lim;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.enforce_public_showcase() from public, anon, authenticated;
drop trigger if exists public_showcase_rules on public.profiles;
create trigger public_showcase_rules before update on public.profiles
  for each row execute function public.enforce_public_showcase();

-- Lo único que ve quien abre el link: la vitrina guardada y el contacto que el dueño eligió (nunca su correo).
create or replace function public.public_showcase(slug text)
returns table (alias text, instagram text, whatsapp text, snapshot jsonb, updated_at timestamptz, pro boolean)
language sql stable security definer set search_path = public as $$
  select p.seller_alias, p.seller_instagram, p.seller_whatsapp, p.showcase_snapshot, p.showcase_updated_at,
         public.user_is_pro(p.id)
  from public.profiles p
  where p.showcase_public and lower(p.showcase_slug) = lower(public_showcase.slug)
  limit 1
$$;
revoke all on function public.public_showcase(text) from public;
grant execute on function public.public_showcase(text) to anon, authenticated;

-- PDF de la vitrina (contados en el servidor). El plan gratis puede crear free_pdfs_month por mes
-- (se renuevan cada mes, llevan la marca y el QR de GoodPull); Pro, ilimitados (se cuentan solo para estadísticas).
create table if not exists public.pdf_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  month   date not null,
  count   integer not null default 0,
  primary key (user_id, month)
);
alter table public.pdf_usage enable row level security;
do $$ begin create policy "propio" on public.pdf_usage for select using (user_id = auth.uid());
exception when duplicate_object then null; end $$;
revoke insert, update, delete, truncate on public.pdf_usage from anon, authenticated;
revoke all on public.pdf_usage from anon;

-- Registra un PDF creado. Devuelve si está permitido, cuántos lleva este mes y el límite (null = ilimitado, Pro).
-- consumir = false solo consulta.
create or replace function public.register_pdf(consumir boolean default true)
returns table (allowed boolean, used integer, pdf_limit integer)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m date := date_trunc('month', now())::date; lim integer; n integer;
begin
  if uid is null then raise exception 'No autenticado'; end if;
  select coalesce(count, 0) into n from public.pdf_usage where user_id = uid and month = m;
  n := coalesce(n, 0);
  if public.user_is_pro(uid) then
    if consumir then
      insert into public.pdf_usage as pu (user_id, month, count) values (uid, m, 1)
      on conflict (user_id, month) do update set count = pu.count + 1;
    end if;
    return query select true, n + (case when consumir then 1 else 0 end), null::integer; return;
  end if;
  lim := coalesce(public.setting('free_pdfs_month'), 2);
  if n >= lim then return query select false, n, lim; return; end if;
  if consumir then
    -- Atómico: solo suma si sigue bajo el límite
    insert into public.pdf_usage as pu (user_id, month, count) values (uid, m, 1)
    on conflict (user_id, month) do update set count = pu.count + 1 where pu.count < lim
    returning pu.count into n;
    if n is null then
      select count into n from public.pdf_usage where user_id = uid and month = m;
      return query select false, n, lim; return;
    end if;
  end if;
  return query select true, n, lim;
end $$;
revoke all on function public.register_pdf(boolean) from public, anon;
grant execute on function public.register_pdf(boolean) to authenticated;

-- Notificaciones personales (alertas de precio). Las crea el sistema; el usuario solo las lee y marca como leídas.
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('price_alert','system')),
  title      text not null check (char_length(title) <= 120),
  body       text check (char_length(body) <= 400),
  data       jsonb,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index if not exists notifications_user on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
do $$ begin
  create policy "propio lectura" on public.notifications for select using (user_id = auth.uid());
  create policy "propio marcar" on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;
revoke all on public.notifications from anon;
revoke insert, delete, truncate, update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Dispositivos para notificaciones push (token de Firebase de cada celular)
create table if not exists public.push_tokens (
  token      text primary key check (char_length(token) between 20 and 4096),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  platform   text not null check (platform in ('ios','android')),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
do $$ begin
  create policy "propio" on public.push_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;
revoke all on public.push_tokens from anon;
-- Los celulares solo se registran con register_push_token (máximo 5 por usuario); el usuario puede verlos y borrarlos
revoke insert, update, truncate, references, trigger on public.push_tokens from authenticated;

-- Guarda (o mueve a esta cuenta) el token del celular. Un token pertenece a un solo usuario.
create or replace function public.register_push_token(t text, plat text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  insert into public.push_tokens(token, user_id, platform, updated_at) values (t, auth.uid(), plat, now())
  on conflict (token) do update set user_id = auth.uid(), platform = excluded.platform, updated_at = now();
  -- Máximo 5 celulares por cuenta: se conservan los más recientes
  delete from public.push_tokens where user_id = auth.uid() and token not in (
    select token from public.push_tokens where user_id = auth.uid() order by updated_at desc limit 5);
end $$;
revoke all on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- Novedades de drops GoodPull (las crea la web de sobres a través de la función drop-announce)
create table if not exists public.announcements (
  id           uuid primary key default gen_random_uuid(),
  external_id  text unique check (char_length(external_id) <= 120),  -- id del drop en la web (evita duplicados)
  title        text not null check (char_length(title) <= 120),
  body         text check (char_length(body) <= 400),
  url          text check (url is null or url ~ '^https://'),
  starts_at    timestamptz,
  created_at   timestamptz not null default now(),
  push_sent_at timestamptz
);
create index if not exists announcements_recent on public.announcements (created_at desc);
alter table public.announcements enable row level security;
do $$ begin create policy "lectura usuarios" on public.announcements for select to authenticated using (true);
exception when duplicate_object then null; end $$;
revoke all on public.announcements from anon;
revoke insert, update, delete, truncate on public.announcements from authenticated;

-- Alertas de precio (las genera el actualizador cada día, después de cargar precios).
-- Para usuarios Pro con alertas activas: si el precio de una carta deseada llega a su precio objetivo.
-- Avisa una vez; si el precio vuelve a subir del objetivo, se puede volver a avisar.
create or replace function public.generate_price_alerts()
returns table (user_id uuid, title text, body text, product_id integer)
language plpgsql security definer set search_path = public as $$
declare r numeric := coalesce(public.latest_usd_clp(), 950);
begin
  -- precio actual de cada deseo con objetivo
  create temp table _w on commit drop as
  select w.user_id, w.product_id, w.sub_type, w.target_price_clp, w.alerted_at, pf.notify_price,
         round(public.item_value_clp(w.product_id, w.sub_type, 'EN', null, coalesce(pf.price_source, 'cl'), r)) as now_clp,
         coalesce(p.name_es, p.name) as pname
  from public.wishlist w
  join public.profiles pf on pf.id = w.user_id
  join public.products p on p.product_id = w.product_id
  where w.target_price_clp is not null and public.user_is_pro(w.user_id);

  -- el precio volvió a subir: se puede avisar de nuevo más adelante
  update public.wishlist w set alerted_at = null
  from _w where _w.user_id = w.user_id and _w.product_id = w.product_id and _w.sub_type = w.sub_type
    and w.alerted_at is not null and _w.now_clp > _w.target_price_clp;

  return query
  with hits as (
    select * from _w
    where now_clp > 0 and now_clp <= target_price_clp and alerted_at is null and notify_price
  ), marked as (
    update public.wishlist w set alerted_at = now()
    from hits h where h.user_id = w.user_id and h.product_id = w.product_id and h.sub_type = w.sub_type
    returning w.user_id
  ), ins as (
    insert into public.notifications(user_id, kind, title, body, data)
    select h.user_id, 'price_alert',
           left(h.pname || ' llegó a tu precio', 120),
           left('Ahora está en $' || to_char(h.now_clp, 'FM999G999G999') || ' (tu objetivo: $' || to_char(h.target_price_clp, 'FM999G999G999') || ').', 400),
           jsonb_build_object('product_id', h.product_id, 'sub_type', h.sub_type)
    from hits h
    returning notifications.user_id, notifications.title, notifications.body, (notifications.data->>'product_id')::int
  )
  select * from ins;
end $$;
revoke all on function public.generate_price_alerts() from public, anon, authenticated;

-- Avisos de drops enviados en los últimos 7 días (para respetar el máximo semanal)
create or replace function public.drops_sent_last_week() returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.announcements where push_sent_at > now() - interval '7 days'
$$;
revoke all on function public.drops_sent_last_week() from public, anon, authenticated;

-- Uso de la base de datos (para avisarte por Telegram antes de llegar al límite del plan)
create or replace function public.db_usage() returns table (used_mb integer, limit_mb integer)
language sql stable security definer set search_path = public as $$
  select (pg_database_size(current_database()) / 1048576)::int, public.setting('db_limit_mb')
$$;
revoke all on function public.db_usage() from public, anon, authenticated;
revoke all on function public.setting(text) from public, anon;
grant execute on function public.setting(text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. TU PANEL DIARIO (Telegram): errores de la app, suscripciones y nombres en español
-- ---------------------------------------------------------------------
-- Errores que la app reporta (solo el mensaje técnico, nunca datos personales). Se borran a los 30 días.
create table if not exists public.app_errors (
  id          bigserial primary key,
  user_id     uuid default auth.uid() references auth.users(id) on delete set null,
  message     text not null check (char_length(message) <= 500),
  place       text check (char_length(place) <= 200),
  app_version text check (char_length(app_version) <= 40),
  created_at  timestamptz not null default now()
);
create index if not exists app_errors_recent on public.app_errors (created_at desc);
alter table public.app_errors enable row level security;
do $$ begin
  create policy "reportar propio" on public.app_errors for insert to authenticated with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;
revoke all on public.app_errors from anon, authenticated;
grant insert (message, place, app_version) on public.app_errors to authenticated;
grant usage on sequence public.app_errors_id_seq to authenticated;

-- Máximo 20 reportes por hora por usuario (evita que alguien llene la base de datos)
create or replace function public.limit_app_errors() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.app_errors where user_id = new.user_id and created_at > now() - interval '1 hour') >= 20 then
    return null;
  end if;
  return new;
end $$;
revoke all on function public.limit_app_errors() from public, anon, authenticated;
drop trigger if exists limit_app_errors on public.app_errors;
create trigger limit_app_errors before insert on public.app_errors for each row execute function public.limit_app_errors();

-- Sugerencias y reportes de problemas (Cuenta → Ayuda). Los guarda la función "feedback" con la sesión
-- del usuario y te los manda por Telegram. Cada usuario solo puede crear (no leer ni cambiar): máximo 5 por hora.
create table if not exists public.feedback (
  id          bigserial primary key,
  user_id     uuid default auth.uid() references auth.users(id) on delete set null,
  kind        text not null default 'sugerencia' check (kind in ('sugerencia','problema')),
  message     text not null check (char_length(message) between 3 and 1000),
  contact     text check (char_length(contact) <= 120),
  platform    text check (platform in ('ios','android','web')),
  app_version text check (char_length(app_version) <= 40),
  created_at  timestamptz not null default now()
);
create index if not exists feedback_recent on public.feedback (created_at desc);
alter table public.feedback enable row level security;
do $$ begin
  create policy "enviar propio" on public.feedback for insert to authenticated with check (user_id = auth.uid());
exception when duplicate_object then null; end $$;
-- La función pide de vuelta solo el id (para saber si se guardó); el resto no se puede leer
do $$ begin
  create policy "ver id propio reciente" on public.feedback for select to authenticated using (user_id = auth.uid() and created_at > now() - interval '1 minute');
exception when duplicate_object then null; end $$;
revoke all on public.feedback from anon, authenticated;
grant insert (kind, message, contact, platform, app_version) on public.feedback to authenticated;
grant select (id) on public.feedback to authenticated;
grant usage on sequence public.feedback_id_seq to authenticated;

create or replace function public.limit_feedback() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.feedback where user_id = new.user_id and created_at > now() - interval '1 hour') >= 5 then
    return null;
  end if;
  return new;
end $$;
revoke all on function public.limit_feedback() from public, anon, authenticated;
drop trigger if exists limit_feedback on public.feedback;
create trigger limit_feedback before insert on public.feedback for each row execute function public.limit_feedback();

-- Cambios de plan (para el resumen: nuevas suscripciones y bajas)
create table if not exists public.plan_events (
  id      bigserial primary key,
  user_id uuid references auth.users(id) on delete cascade,
  plan    text not null,
  at      timestamptz not null default now()
);
alter table public.plan_events enable row level security;
revoke all on public.plan_events from anon, authenticated;

create or replace function public.set_plan(uid uuid, new_plan text, until timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare old text;
begin
  select plan into old from public.profiles where id = uid;
  update public.profiles set plan = new_plan, plan_until = until where id = uid;
  if old is distinct from new_plan then insert into public.plan_events(user_id, plan) values (uid, new_plan); end if;
end $$;
revoke all on function public.set_plan(uuid, text, timestamptz) from public, anon, authenticated;

-- Resumen para tu aviso diario de Telegram (solo lo llama el actualizador con la service key)
create or replace function public.admin_summary() returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare j jsonb;
begin
  delete from public.app_errors where created_at < now() - interval '30 days';
  delete from public.feedback where created_at < now() - interval '365 days';
  select jsonb_build_object(
    'users_total',   (select count(*) from auth.users),
    'users_new_24h', (select count(*) from auth.users where created_at > now() - interval '24 hours'),
    'pro_active',    (select count(*) from public.profiles where plan = 'pro' and (plan_until is null or plan_until > now())),
    'pro_new_24h',   (select count(*) from public.plan_events where plan = 'pro' and at > now() - interval '24 hours'),
    'pro_lost_24h',  (select count(*) from public.plan_events where plan = 'free' and at > now() - interval '24 hours'),
    'errors_24h',    (select count(*) from public.app_errors where created_at > now() - interval '24 hours'),
    'top_errors',    (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
                        select left(message, 120) as message, count(*) as n from public.app_errors
                        where created_at > now() - interval '24 hours' group by 1 order by 2 desc limit 3) t),
    'db_used_mb',    (pg_database_size(current_database()) / 1048576)::int,
    'db_limit_mb',   public.setting('db_limit_mb')
  ) into j;
  return j;
end $$;
revoke all on function public.admin_summary() from public, anon, authenticated;

-- Nombres oficiales en español (los carga el actualizador desde updater/data/es-names.json)
create or replace function public.apply_es_names(set_names jsonb, product_names jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0; c integer;
begin
  update public.sets s set name_es = x.value
  from jsonb_each_text(coalesce(set_names, '{}'::jsonb)) x
  where s.group_id = x.key::int and s.name_es is distinct from x.value;
  get diagnostics c = row_count; n := n + c;
  update public.products p set name_es = x.value
  from jsonb_each_text(coalesce(product_names, '{}'::jsonb)) x
  where p.product_id = x.key::int and p.name_es is distinct from x.value;
  get diagnostics c = row_count; n := n + c;
  return n;
end $$;
revoke all on function public.apply_es_names(jsonb, jsonb) from public, anon, authenticated;

-- Celulares a los que enviar una notificación, respetando lo que eligió cada usuario
--   'drops'       → solo quienes activaron "Novedades de drops GoodPull"
--   'price_alert' → los usuarios indicados que tienen activas las alertas de precio
create or replace function public.push_targets(audience text, uids uuid[] default null)
returns table (token text, platform text, user_id uuid)
language sql stable security definer set search_path = public as $$
  select t.token, t.platform, t.user_id
  from public.push_tokens t
  join public.profiles p on p.id = t.user_id
  where case audience
          when 'drops' then p.notify_drops
          when 'price_alert' then p.notify_price and t.user_id = any(uids)
          else t.user_id = any(uids)
        end
$$;
revoke all on function public.push_targets(text, uuid[]) from public, anon, authenticated;
