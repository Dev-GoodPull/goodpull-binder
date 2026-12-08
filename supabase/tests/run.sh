#!/bin/bash
# Corre las pruebas de seguridad contra un Postgres LOCAL y desechable (nunca contra producción).
# Ejemplo con Docker:
#   docker run --rm -d --name gp-test -e POSTGRES_HOST_AUTH_METHOD=trust -p 5499:5432 postgres:16
#   DATABASE_URL=postgres://postgres@localhost:5499/postgres bash supabase/tests/run.sh
set -e
: "${DATABASE_URL:?Define DATABASE_URL de un Postgres local de pruebas}"
case "$DATABASE_URL" in *supabase.co*|*supabase.com*) echo "No corras esto contra Supabase: borra el esquema public."; exit 1;; esac
DIR="$(cd "$(dirname "$0")" && pwd)"
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$DIR/setup-local.sql" >/dev/null 2>&1
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$DIR/../schema.sql" >/dev/null 2>&1
OUT=$(psql "$DATABASE_URL" -q -f "$DIR/security.sql" 2>&1 | grep -E "OK:|FALLA:" | sed -E 's/^.*(NOTICE|WARNING):  //')
echo "$OUT"
OKS=$(echo "$OUT" | grep -c "^OK:" || true); FAILS=$(echo "$OUT" | grep -c "^FALLA:" || true)
echo; echo "Resultado: $OKS OK · $FAILS FALLA"
[ "$FAILS" -eq 0 ]
