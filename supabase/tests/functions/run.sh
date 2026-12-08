#!/bin/bash
# Pruebas de las funciones de Supabase (necesita Deno: https://deno.com). Uso: bash supabase/tests/functions/run.sh
cd "$(dirname "$0")"
OUT=$(for t in *.test.ts; do deno run --allow-all --config deno.json "$t" 2>&1; done | grep -E "^(OK|FALLA):")
echo "$OUT"
echo; echo "Resultado: $(echo "$OUT" | grep -c '^OK:') OK · $(echo "$OUT" | grep -c '^FALLA:') FALLA"
! echo "$OUT" | grep -q '^FALLA:'
