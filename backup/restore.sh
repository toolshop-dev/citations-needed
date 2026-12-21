#!/bin/sh
# Restores one dump from Object Storage into a scratch database on the server in DATABASE_URL,
# checks that the public schema has a table, then drops the scratch database. The drop runs on exit
# whether or not the check passed. Usage: restore.sh backups/citations-needed-<UTC timestamp>.dump
# Required: DATABASE_URL, BACKUP_BUCKET, BACKUP_REGION, SCW_ACCESS_KEY, SCW_SECRET_KEY. Secrets are never printed.
set -eu

fail() {
  echo "restore.sh: $*" >&2
  exit 1
}

[ $# -eq 1 ] || fail "usage: restore.sh <key>"
KEY=$1

for name in DATABASE_URL BACKUP_BUCKET BACKUP_REGION SCW_ACCESS_KEY SCW_SECRET_KEY; do
  eval "value=\${$name:-}"
  [ -n "$value" ] || fail "missing required variable $name"
done

SCRATCH_DB=citations_restore_check
LIVE_DB=${POSTGRES_DB:-citations_needed}

# DATABASE_URL is postgres://user:password@host:port/name. Split it around the database name, so the
# scratch database goes on the same server. A query string is refused: libpq can take a database name
# from a query key (even percent-encoded), which the path checks below would not see.
case "$DATABASE_URL" in
  *\?*) fail "DATABASE_URL has a query string; restore.sh takes only a URL with a database path" ;;
esac
rest=${DATABASE_URL#*://}
case "$rest" in
  */*) ;;
  *) fail "DATABASE_URL has no database name" ;;
esac
server_url=${DATABASE_URL%/*}
name=${DATABASE_URL##*/}
[ -n "$name" ] || fail "DATABASE_URL has no database name"
[ "$name" != "$SCRATCH_DB" ] || fail "refusing to run: DATABASE_URL names $SCRATCH_DB, which is the scratch database"
# Only the server is used, and the scratch name is fixed. The one thing to refuse is a live database that has the scratch name.
[ "$LIVE_DB" != "$SCRATCH_DB" ] || fail "refusing to run: POSTGRES_DB is $SCRATCH_DB, the scratch database name"

ADMIN_URL="$server_url/postgres"
SCRATCH_URL="$server_url/$SCRATCH_DB"
ENDPOINT="https://s3.$BACKUP_REGION.scw.cloud"
export AWS_ACCESS_KEY_ID="$SCW_ACCESS_KEY"
export AWS_SECRET_ACCESS_KEY="$SCW_SECRET_KEY"
export AWS_DEFAULT_REGION="$BACKUP_REGION"

WORK=$(mktemp -d "${TMPDIR:-/tmp}/restore.XXXXXX")
DUMP="$WORK/dump"

cleanup() {
  status=$?
  rm -rf "$WORK"
  if ! psql "$ADMIN_URL" -q -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $SCRATCH_DB" > /dev/null 2>&1; then
    echo "restore.sh: could not drop $SCRATCH_DB; drop it by hand" >&2
    status=1
  fi
  exit "$status"
}
trap cleanup EXIT

aws --endpoint-url "$ENDPOINT" s3 cp "s3://$BACKUP_BUCKET/$KEY" "$DUMP" > /dev/null
psql "$ADMIN_URL" -q -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $SCRATCH_DB" -c "CREATE DATABASE $SCRATCH_DB" > /dev/null
pg_restore --no-owner --dbname "$SCRATCH_URL" "$DUMP"

count=$(psql "$SCRATCH_URL" -tAc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
[ "${count:-0}" -ge 1 ] 2>/dev/null || fail "restore check failed: no tables in the public schema"
echo "restore.sh: restore check passed, $count table(s) in the public schema"
