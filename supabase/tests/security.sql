-- Pruebas de seguridad de la base de datos. Cada línea imprime OK o FALLA.
-- Se ejecutan con run.sh (que carga setup-local.sql y schema.sql antes).
\set VERBOSITY terse
set client_min_messages = notice;

create function pg_temp.debe_fallar(etiqueta text, sentencia text) returns void language plpgsql as $$
begin
  begin execute sentencia; raise warning 'FALLA: % (se permitió)', etiqueta;
  exception when others then raise notice 'OK: % → bloqueado (%)', etiqueta, left(sqlerrm, 70); end;
end $$;
create function pg_temp.debe_funcionar(etiqueta text, sentencia text) returns void language plpgsql as $$
begin
  begin execute sentencia; raise notice 'OK: % → funciona', etiqueta;
  exception when others then raise warning 'FALLA: % (%)', etiqueta, sqlerrm; end;
end $$;
create function pg_temp.debe_ser(etiqueta text, consulta text, esperado text) returns void language plpgsql as $$
declare v text;
begin
  execute consulta into v;
  if v is not distinct from esperado then raise notice 'OK: % = %', etiqueta, v;
  else raise warning 'FALLA: % = % (se esperaba %)', etiqueta, v, esperado; end if;
exception when others then raise warning 'FALLA: % (%)', etiqueta, sqlerrm;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Datos de prueba: A (gratis) y B (Pro)
insert into auth.users values ('aaaaaaaa-0000-0000-0000-000000000001','a@test.cl'),('bbbbbbbb-0000-0000-0000-000000000002','b@test.cl');
insert into sets(group_id, category_id, name) values (1, 3, 'Set de prueba');
insert into products(product_id, group_id, kind, name, number, number_sort) values (10, 1, 'card', 'Pikachu', '001/100', 1);
insert into purchases(id, user_id, total_clp) values ('cccccccc-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002', 5000);
insert into collection_items(user_id, product_id) values ('bbbbbbbb-0000-0000-0000-000000000002', 10);
select set_plan('bbbbbbbb-0000-0000-0000-000000000002', 'pro', now() + interval '30 days');

-- ===== Como usuario A =====
set role authenticated;
select set_config('app.uid', 'aaaaaaaa-0000-0000-0000-000000000001', false);

select pg_temp.debe_fallar('Cambiarse el plan a Pro', $$update profiles set plan = 'pro' where id = auth.uid()$$);
select pg_temp.debe_fallar('Borrar su propio perfil', $$delete from profiles where id = auth.uid()$$);
select pg_temp.debe_fallar('Crear un perfil Pro', $$insert into profiles(id, plan) values (auth.uid(), 'pro')$$);
select pg_temp.debe_fallar('Activarse Pro con la función de pagos', $$select set_plan(auth.uid(), 'pro', null)$$);
select pg_temp.debe_fallar('Ejecutar la tarea diaria', $$select daily_snapshot()$$);
select pg_temp.debe_fallar('Consultar si otro usuario es Pro', $$select user_is_pro('bbbbbbbb-0000-0000-0000-000000000002')$$);
select pg_temp.debe_fallar('Modificar precios del catálogo', $$insert into prices(product_id, sub_type, market_usd) values (10, 'Normal', 99999)$$);
select pg_temp.debe_fallar('Modificar productos del catálogo', $$update products set name = 'X' where product_id = 10$$);
select pg_temp.debe_fallar('Asociar carta a compra ajena', $$insert into collection_items(product_id, purchase_id) values (10, 'cccccccc-0000-0000-0000-000000000003')$$);
select pg_temp.debe_fallar('Texto gigante en notas', $$insert into collection_items(product_id, notes) values (10, repeat('x', 5000))$$);
select pg_temp.debe_fallar('Precio negativo', $$insert into collection_items(product_id, manual_price_clp) values (10, -1)$$);
select pg_temp.debe_fallar('Cantidad absurda', $$insert into collection_items(product_id, quantity) values (10, 999999999)$$);
select pg_temp.debe_fallar('Idioma inválido', $$insert into collection_items(product_id, language) values (10, 'javascript')$$);
select pg_temp.debe_fallar('Link inseguro en catálogo', $$insert into prices_cl(product_id, language, market_clp, source_url) values (10, 'ES', 1000, 'javascript:alert(1)')$$);
select pg_temp.debe_ser('Cartas de B visibles para A', $$select count(*)::text from collection_items where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, '0');
select pg_temp.debe_ser('Compras de B visibles para A', $$select count(*)::text from purchases where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, '0');
select pg_temp.debe_ser('Perfiles visibles para A', $$select count(*)::text from profiles$$, '1');
select pg_temp.debe_ser('Historial de precios (A es gratis)', $$select count(*)::text from price_history$$, '0');

-- Uso normal
select pg_temp.debe_funcionar('Registrar compra propia', $$insert into purchases(id, total_clp, description) values ('dddddddd-0000-0000-0000-000000000004', 1000, 'mi compra')$$);
select pg_temp.debe_funcionar('Agregar carta a compra propia', $$insert into collection_items(product_id, purchase_id, language) values (10, 'dddddddd-0000-0000-0000-000000000004', 'ES')$$);
select pg_temp.debe_funcionar('Registrar venta', $$insert into sales(product_id, price_clp) values (10, 5000)$$);
select pg_temp.debe_funcionar('Editar nombre y fuente de precios', $$update profiles set display_name = 'Edu', price_source = 'usd' where id = auth.uid()$$);
select pg_temp.debe_funcionar('Leer el catálogo', $$select * from products$$);
select pg_temp.debe_funcionar('Calcular el portafolio', $$select * from my_portfolio()$$);
select pg_temp.debe_ser('Borrar compra deja la carta sin compra', $$delete from purchases where id = 'dddddddd-0000-0000-0000-000000000004' returning 'x'$$, 'x');
select pg_temp.debe_ser('La carta sigue existiendo', $$select count(*)::text from collection_items$$, '1');

-- Límite del plan gratis (10 compras)
select pg_temp.debe_funcionar('10 compras en plan gratis', $$insert into purchases(total_clp) select 1 from generate_series(1, 10)$$);
select pg_temp.debe_fallar('Compra 11 en plan gratis', $$insert into purchases(total_clp) values (1)$$);
select pg_temp.debe_ser('Venta registrada (1 de 10 del plan gratis)', $$select count(*)::text from (select 1) x where (select count(*) from sales) = 1$$, '1');

-- Escáner (Pro): el plan gratis tiene 3 escaneos de prueba EN TOTAL, contados en el servidor
select pg_temp.debe_funcionar('3 escaneos de prueba en el plan gratis', $$select register_scan() from generate_series(1, 3)$$);
select pg_temp.debe_ser('Escaneo 4 bloqueado (el escáner es de Pro)', $$select allowed::text from register_scan()$$, 'false');
select pg_temp.debe_ser('Consultar no consume', $$select used::text from register_scan(false)$$, '3');
select pg_temp.debe_fallar('Borrarse el contador de escaneos', $$delete from scan_usage where user_id = auth.uid()$$);
select pg_temp.debe_fallar('Escribir su contador de escaneos', $$update scan_usage set count = 0$$);
select pg_temp.debe_ser('Contador sigue en 3', $$select count::text from scan_usage$$, '3');
select pg_temp.debe_ser('La prueba no se renueva cada mes (fila única de prueba)', $$select month::text from scan_usage$$, '1970-01-01');

-- PDF de la vitrina: el plan gratis puede crear 2 por mes, contados en el servidor
select pg_temp.debe_ser('PDF 1 del mes (gratis)', $$select (allowed and used = 1 and pdf_limit = 2)::text from register_pdf()$$, 'true');
select pg_temp.debe_ser('PDF 2 del mes (gratis)', $$select allowed::text from register_pdf()$$, 'true');
select pg_temp.debe_ser('PDF 3 bloqueado (más PDF es de Pro)', $$select allowed::text from register_pdf()$$, 'false');
select pg_temp.debe_ser('Consultar PDF no consume', $$select used::text from register_pdf(false)$$, '2');
select pg_temp.debe_fallar('Borrarse el contador de PDF', $$delete from pdf_usage where user_id = auth.uid()$$);
select pg_temp.debe_fallar('Escribir su contador de PDF', $$update pdf_usage set count = 0$$);
select pg_temp.debe_ser('Contador de PDF sigue en 2 y es del mes actual', $$select (count = 2 and month = date_trunc('month', now())::date)::text from pdf_usage$$, 'true');

-- Productos sellados: propios (sin catálogo), por decidir, abiertos
select pg_temp.debe_funcionar('Agregar producto sellado propio (sin catálogo)', $$insert into collection_items(custom_name, quantity, price_paid_clp, sealed_status) values ('Caja misteriosa feria', 2, 15000, 'pendiente')$$);
select pg_temp.debe_fallar('Registro sin producto ni nombre', $$insert into collection_items(quantity) values (1)$$);
select pg_temp.debe_fallar('Estado de sellado inventado', $$insert into collection_items(product_id, sealed_status) values (10, 'perdido')$$);
select pg_temp.debe_fallar('Nombre propio gigante', $$insert into collection_items(custom_name) values (repeat('x', 500))$$);
select pg_temp.debe_ser('Valor del producto propio = lo que pagaste', $$select value_clp::int::text from my_portfolio()$$, '30000');
select pg_temp.debe_funcionar('Abrir el producto (deja de sumar valor; el costo sigue invertido)', $$update collection_items set sealed_status = 'abierto', opened_at = now(), cards_pending = true, hit_product_id = 10, hit_sub_type = 'Normal' where custom_name is not null$$);
select pg_temp.debe_ser('Abierto vale 0 y no cuenta como sellado', $$select value_clp::int || '|' || sealed || '|' || (invested_clp - (select sum(total_clp) from purchases))::int from my_portfolio()$$, '0|0|30000');
select pg_temp.debe_funcionar('Vender un producto propio', $$insert into sales(custom_name, price_clp) values ('Caja misteriosa feria', 20000)$$);
select pg_temp.debe_fallar('Venta sin producto ni nombre', $$insert into sales(price_clp) values (1)$$);
delete from sales where custom_name is not null;
delete from collection_items where custom_name is not null;

-- Vitrina: máximo 10 cartas en el plan gratis, nunca más copias de las que tienes, precio propio solo Pro
insert into collection_items(product_id, quantity, notes) select 10, 3, 'vitrina-' || g from generate_series(1, 11) g;
select pg_temp.debe_funcionar('Poner 10 cartas en la vitrina (plan gratis)', $$update collection_items set showcase_qty = 1 where notes in (select 'vitrina-' || g from generate_series(1, 10) g)$$);
select pg_temp.debe_fallar('La carta 11 en la vitrina pide Pro', $$update collection_items set showcase_qty = 1 where notes = 'vitrina-11'$$);
select pg_temp.debe_funcionar('Cambiar cuántas copias ofreces de una que ya está', $$update collection_items set showcase_qty = 2 where notes = 'vitrina-1'$$);
select pg_temp.debe_ser('No se ofrecen más copias de las que tienes', $$update collection_items set showcase_qty = 50 where notes = 'vitrina-2' returning showcase_qty::text$$, '3');
select pg_temp.debe_ser('Al vender (bajar la cantidad) baja lo ofrecido', $$update collection_items set quantity = 1 where notes = 'vitrina-2' returning showcase_qty::text$$, '1');
select pg_temp.debe_fallar('Precio propio en la vitrina es de Pro', $$update collection_items set showcase_price_clp = 5000 where notes = 'vitrina-1'$$);
-- Vitrina pública
select pg_temp.debe_fallar('Publicar la vitrina sin nombre de link', $$update profiles set showcase_public = true where id = auth.uid()$$);
select pg_temp.debe_fallar('Nombre de link reservado', $$update profiles set showcase_slug = 'admin' where id = auth.uid()$$);
select pg_temp.debe_fallar('Nombre de link con caracteres raros', $$update profiles set showcase_slug = 'a b<script>' where id = auth.uid()$$);
select pg_temp.debe_funcionar('Publicar la vitrina con su link', $$update profiles set showcase_slug = 'Vende-Uno', showcase_public = true, showcase_snapshot = '{"offer":[{"id":10,"p":1000}],"wants":[]}', showcase_updated_at = now() where id = auth.uid()$$);
select pg_temp.debe_fallar('Vitrina gratis con más de 10 cartas en el link', $$update profiles set showcase_snapshot = jsonb_build_object('offer', (select jsonb_agg(jsonb_build_object('id', g)) from generate_series(1, 11) g)) where id = auth.uid()$$);
select pg_temp.debe_fallar('Lo que pagas en Busco (precio propio) es de Pro', $$insert into wishlist(product_id, sub_type, offer_price_clp) values (10, 'Holofoil', 3000)$$);
select pg_temp.debe_funcionar('Agregar a Busco sin precio propio (plan gratis)', $$insert into wishlist(product_id, sub_type) values (10, 'Holofoil') on conflict do nothing$$);
select pg_temp.debe_funcionar('Guardar el % que pagas en Busco', $$update profiles set want_pct = 80 where id = auth.uid()$$);
select pg_temp.debe_funcionar('Guardar contacto y ajuste de la vitrina', $$update profiles set seller_alias = 'Edu TCG', seller_instagram = 'goodpull.cl', seller_whatsapp = '+56 9 1234 5678', showcase_pct = 90, showcase_round = 500 where id = auth.uid()$$);
select pg_temp.debe_fallar('Instagram con caracteres raros', $$update profiles set seller_instagram = '<script>' where id = auth.uid()$$);
select pg_temp.debe_fallar('Ajuste de precio absurdo', $$update profiles set showcase_pct = 5000 where id = auth.uid()$$);
delete from collection_items where notes like 'vitrina-%';

-- Ajustes y notificaciones
select pg_temp.debe_fallar('Cambiar los límites del plan', $$update app_settings set value = 9999$$);
select pg_temp.debe_fallar('Crearse una notificación', $$insert into notifications(user_id, kind, title) values (auth.uid(), 'system', 'x')$$);
select pg_temp.debe_fallar('Editar el texto de una notificación', $$update notifications set title = 'x'$$);
select pg_temp.debe_ser('Notificaciones de B visibles para A', $$select count(*)::text from notifications where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, '0');
select pg_temp.debe_funcionar('Activar avisos de drops', $$update profiles set notify_drops = true where id = auth.uid()$$);
select pg_temp.debe_funcionar('Registrar el token del celular', $$select register_push_token(repeat('t', 40), 'ios')$$);
select pg_temp.debe_ser('Tokens de otros visibles', $$select count(*)::text from push_tokens where user_id <> auth.uid()$$, '0');
select pg_temp.debe_fallar('Crear una novedad de drop', $$insert into announcements(title) values ('falso drop')$$);
select pg_temp.debe_funcionar('Leer novedades de drops', $$select * from announcements$$);
select pg_temp.debe_fallar('Generar alertas de precio', $$select * from generate_price_alerts()$$);
select pg_temp.debe_fallar('Ver uso de la base de datos', $$select * from db_usage()$$);
reset role;

-- ===== Como usuario B (Pro) =====
set role authenticated;
select set_config('app.uid', 'bbbbbbbb-0000-0000-0000-000000000002', false);
select pg_temp.debe_ser('B es Pro', $$select is_pro()::text$$, 'true');
select pg_temp.debe_funcionar('Pro sin límite de compras', $$insert into purchases(total_clp) select 1 from generate_series(1, 20)$$);
select pg_temp.debe_ser('Pro escanea sin límite', $$select (allowed and scan_limit is null)::text from register_scan()$$, 'true');
select pg_temp.debe_ser('Pro pone lo que paga en Busco', $$with x as (insert into wishlist (product_id, sub_type, offer_price_clp) values (10, 'Reverse Holofoil', 5000) on conflict (user_id, product_id, sub_type) do update set offer_price_clp = 5000 returning offer_price_clp) select offer_price_clp::text from x$$, '5000');
select pg_temp.debe_ser('Pro crea PDF sin límite', $$select bool_and(allowed and pdf_limit is null)::text from (select (register_pdf()).* from generate_series(1, 5)) x$$, 'true');
select pg_temp.debe_funcionar('Pro agrega deseo con precio objetivo', $$insert into wishlist(product_id, sub_type, target_price_clp) values (10, 'Normal', 5000)$$);
select pg_temp.debe_funcionar('Pro: vitrina sin límite y con precio propio', $$insert into collection_items(product_id, quantity, showcase_qty, showcase_price_clp) select 10, 1, 1, 7000 from generate_series(1, 15)$$);
reset role;

-- ===== Anónimo =====
set role anon;
select set_config('app.uid', '', false);
select pg_temp.debe_fallar('Anónimo lee compras', $$select * from purchases$$);
select pg_temp.debe_fallar('Anónimo lee perfiles', $$select * from profiles$$);
select pg_temp.debe_fallar('Anónimo lee colecciones', $$select * from collection_items$$);
select pg_temp.debe_fallar('Anónimo lee novedades', $$select * from announcements$$);
select pg_temp.debe_fallar('Anónimo registra escaneo', $$select * from register_scan()$$);
select pg_temp.debe_fallar('Anónimo registra PDF', $$select * from register_pdf()$$);
select pg_temp.debe_ser('Anónimo ve una vitrina pública por su link (sin correo)', $$select (snapshot -> 'offer' -> 0 ->> 'id') || '|' || coalesce(alias, '-') from public_showcase('vende-uno')$$, '10|Edu TCG');
select pg_temp.debe_ser('Anónimo no ve vitrinas que no existen', $$select count(*)::text from public_showcase('no-existe')$$, '0');
select pg_temp.debe_fallar('Anónimo lee perfiles directo', $$select showcase_snapshot from profiles limit 1$$);
select pg_temp.debe_funcionar('Anónimo lee el catálogo', $$select * from sets$$);
reset role;

-- ===== Alertas de precio (sistema, con B todavía Pro) =====
insert into fx_rates(day, usd_clp) values (current_date, 1000);
insert into prices(product_id, sub_type, market_usd) values (10, 'Normal', 4.00);
select pg_temp.debe_ser('Alerta generada (precio $4.000 ≤ objetivo $5.000)', $$select count(*)::text from generate_price_alerts()$$, '1');
select pg_temp.debe_ser('No se repite al día siguiente', $$select count(*)::text from generate_price_alerts()$$, '0');
update prices set market_usd = 9 where product_id = 10;
select pg_temp.debe_ser('Sube el precio: no avisa', $$select count(*)::text from generate_price_alerts()$$, '0');
update prices set market_usd = 3 where product_id = 10;
select pg_temp.debe_ser('Vuelve a bajar: avisa otra vez', $$select count(*)::text from generate_price_alerts()$$, '1');
set role authenticated;
select set_config('app.uid', 'bbbbbbbb-0000-0000-0000-000000000002', false);
select pg_temp.debe_ser('B ve sus 2 alertas', $$select count(*)::text from notifications$$, '2');
select pg_temp.debe_funcionar('B marca una alerta como leída', $$update notifications set read_at = now()$$);
reset role;

-- ===== Historial solo cuando cambia el precio =====
insert into price_history(product_id, sub_type, day, market_usd) values (10, 'Normal', current_date - 1, 3);
select daily_snapshot();
select pg_temp.debe_ser('Precio igual a ayer: no se guarda fila nueva', $$select count(*)::text from price_history where day = current_date$$, '0');
update prices set market_usd = 3.5 where product_id = 10;
select daily_snapshot();
select pg_temp.debe_ser('Precio distinto: se guarda', $$select count(*)::text from price_history where day = current_date$$, '1');
select pg_temp.debe_ser('Resumen diario solo para Pro (A gratis no)', $$select count(*)::text from portfolio_snapshots where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, '0');
select pg_temp.debe_ser('Resumen diario de B (Pro)', $$select count(*)::text from portfolio_snapshots where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'$$, '1');

-- ===== Pro vencido =====
select set_plan('bbbbbbbb-0000-0000-0000-000000000002', 'pro', now() - interval '1 day');
set role authenticated;
select set_config('app.uid', 'bbbbbbbb-0000-0000-0000-000000000002', false);
select pg_temp.debe_ser('Pro vencido ya no es Pro', $$select is_pro()::text$$, 'false');
select pg_temp.debe_ser('Al vencer Pro no se borra nada', $$select (count(*) > 20)::text from purchases$$, 'true');
select pg_temp.debe_fallar('Pero no puede agregar más sobre el límite', $$insert into purchases(total_clp) values (1)$$);
reset role;

-- ===== Tareas del sistema (service key) =====
select pg_temp.debe_funcionar('Tarea diaria como sistema', $$select daily_snapshot()$$);

-- ===== Errores de la app y panel diario =====
set role authenticated;
select set_config('app.uid', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select pg_temp.debe_funcionar('Usuario reporta un error de la app', $$insert into app_errors(message, place) values ('TypeError: x', 'Home')$$);
select pg_temp.debe_fallar('Usuario no puede leer errores', $$select * from app_errors$$);
select pg_temp.debe_fallar('Usuario no puede reportar a nombre de otro', $$insert into app_errors(user_id, message) values ('bbbbbbbb-0000-0000-0000-000000000002', 'x')$$);
select pg_temp.debe_fallar('Usuario no puede ver el panel diario', $$select admin_summary()$$);
select pg_temp.debe_fallar('Usuario no puede cargar nombres', $$select apply_es_names('{}'::jsonb, '{}'::jsonb)$$);
select pg_temp.debe_fallar('Usuario no ve cambios de plan', $$select * from plan_events$$);
-- Sugerencias y reportes (Cuenta → Ayuda): solo crear, nunca leer las de otros; máximo 5 por hora
select pg_temp.debe_funcionar('Usuario envía una sugerencia', $$insert into feedback(kind, message, platform) values ('sugerencia', 'Agreguen modo oscuro', 'ios')$$);
select pg_temp.debe_fallar('Sugerencia a nombre de otro', $$insert into feedback(user_id, message) values ('bbbbbbbb-0000-0000-0000-000000000002', 'hola hola')$$);
select pg_temp.debe_fallar('Usuario no puede leer el texto de las sugerencias', $$select message from feedback$$);
select pg_temp.debe_fallar('Usuario no puede borrar sugerencias', $$delete from feedback$$);
select pg_temp.debe_fallar('Tipo de reporte inventado', $$insert into feedback(kind, message) values ('spam', 'hola hola')$$);
do $$ begin for i in 1..10 loop insert into feedback(message) values ('spam spam'); end loop; end $$;
do $$ begin for i in 1..30 loop insert into app_errors(message) values ('spam'); end loop; end $$;
reset role;
select pg_temp.debe_ser('Máximo 20 reportes por hora por usuario', $$select count(*)::text from app_errors where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, '20');
select pg_temp.debe_ser('Máximo 5 sugerencias por hora por usuario', $$select count(*)::text from feedback where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, '5');
set role anon;
select pg_temp.debe_fallar('Anónimo no puede reportar errores', $$insert into app_errors(message) values ('x')$$);
select pg_temp.debe_fallar('Anónimo no puede enviar sugerencias', $$insert into feedback(message) values ('hola hola')$$);
reset role;
select pg_temp.debe_ser('Panel diario cuenta los errores', $$select (admin_summary()->>'errors_24h')$$, '20');
select pg_temp.debe_ser('Panel diario registra el cambio a Pro', $$select ((admin_summary()->>'pro_new_24h')::int >= 1)::text$$, 'true');
select pg_temp.debe_ser('Nombres en español se cargan', $$select apply_es_names('{}'::jsonb, '{"10":"Pikachu ES"}'::jsonb)::text$$, '1');

-- ===== Notificaciones: a quién se envían =====
insert into push_tokens(token, user_id, platform) values
  ('token-de-prueba-A-0000000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'ios'),
  ('token-de-prueba-B-0000000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 'android');
update profiles set notify_drops = false;
update profiles set notify_drops = true where id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.debe_ser('Drops: solo a quien los activó', $$select string_agg(platform, ',') from push_targets('drops')$$, 'android');
update profiles set notify_price = false where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.debe_ser('Alertas: respeta si el usuario las apagó', $$select count(*)::text from push_targets('price_alert', array['aaaaaaaa-0000-0000-0000-000000000001'::uuid])$$, '0');
set role authenticated;
select set_config('app.uid', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select pg_temp.debe_fallar('Usuario no puede listar celulares de otros', $$select * from push_targets('drops')$$);
select pg_temp.debe_fallar('Usuario no puede insertar celulares directo (solo con register_push_token)', $$insert into push_tokens(token, platform) values (repeat('x', 30), 'ios')$$);
select pg_temp.debe_funcionar('Registrar 7 celulares', $$select register_push_token('celular-numero-' || i || '-000000000000', 'ios') from generate_series(1, 7) i$$);
select pg_temp.debe_ser('Máximo 5 celulares por cuenta', $$select count(*)::text from push_tokens$$, '5');
select pg_temp.debe_funcionar('Usuario puede borrar su celular (al cerrar sesión)', $$delete from push_tokens where token = 'celular-numero-7-000000000000'$$);
select pg_temp.debe_ser('Usuario no ve el celular de otro usuario', $$select count(*)::text from push_tokens where token = 'token-de-prueba-B-0000000000000000'$$, '0');
reset role;
