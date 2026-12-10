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

# DATABASE_URL is postgres://user:password@host:port/name, optionally followed by ?options.
# Split it around the database name, so the scratch database goes on the same server.
query=""
case "$DATABASE_URL" in
  *\?*) query="?${DATABASE_URL#*\?}" ;;
esac
without_query=${DATABASE_URL%%\?*}
rest=${without_query#*://}
case "$rest" in
  */*) ;;
  *) fail "DATABASE_URL has no database name" ;;
esac
server_url=${without_query%/*}
name=${without_query##*/}
[ -n "$name" ] || fail "DATABASE_URL has no database name"
# libpq lets a dbname= query parameter override the path name, so any such parameter is refused.
case "$query" in
  *[Dd][Bb][Nn][Aa][Mm][Ee]=*) fail "refusing to run: DATABASE_URL sets dbname in its query string, which overrides the database name" ;;
esac
[ "$name" != "$LIVE_DB" ] || fail "refusing to run: DATABASE_URL names the live database $LIVE_DB"
[ "$name" != "$SCRATCH_DB" ] || fail "refusing to run: DATABASE_URL names $SCRATCH_DB, which is the scratch database"

ADMIN_URL="$server_url/postgres$query"
SCRATCH_URL="$server_url/$SCRATCH_DB$query"
ENDPOINT="https://s3.$BACKUP_REGION.scaleway.com"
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
