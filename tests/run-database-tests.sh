#!/bin/sh
# Requer um PostgreSQL local. Cria e recria o banco "finance_test".
set -e
cd "$(dirname "$0")/.."
dropdb --if-exists finance_test; createdb finance_test
for f in tests/supabase-stub.sql database/schema.sql database/policies.sql database/schema.sql database/policies.sql tests/database.sql; do
  psql -q -X -v ON_ERROR_STOP=1 -d finance_test -f "$f" -o /dev/null
done
echo "TODOS OS TESTES DO BANCO PASSARAM"
