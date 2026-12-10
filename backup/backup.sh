#!/bin/sh
# Dumps the database in DATABASE_URL, uploads the dump to Scaleway Object Storage, then deletes
# dumps under backups/ older than BACKUP_RETENTION_DAYS. Secrets are never printed.
# Required: DATABASE_URL, BACKUP_BUCKET, BACKUP_REGION, SCW_ACCESS_KEY, SCW_SECRET_KEY.
set -eu

fail() {
  echo "backup.sh: $*" >&2
  exit 1
}

for name in DATABASE_URL BACKUP_BUCKET BACKUP_REGION SCW_ACCESS_KEY SCW_SECRET_KEY; do
  eval "value=\${$name:-}"
  [ -n "$value" ] || fail "missing required variable $name"
done

RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-30}
case "$RETENTION_DAYS" in
  '' | *[!0-9]*) fail "BACKUP_RETENTION_DAYS must be a whole number of days" ;;
esac
[ "$RETENTION_DAYS" -ge 1 ] || fail "BACKUP_RETENTION_DAYS must be at least 1"

export AWS_ACCESS_KEY_ID="$SCW_ACCESS_KEY"
export AWS_SECRET_ACCESS_KEY="$SCW_SECRET_KEY"
export AWS_DEFAULT_REGION="$BACKUP_REGION"
ENDPOINT="https://s3.$BACKUP_REGION.scaleway.com"

WORK=$(mktemp -d "${TMPDIR:-/tmp}/backup.XXXXXX")
trap 'rm -rf "$WORK"' EXIT

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
KEY="backups/citations-needed-$STAMP.dump"
DUMP="$WORK/dump"

pg_dump --format=custom --compress=9 --no-owner "$DATABASE_URL" > "$DUMP"
aws --endpoint-url "$ENDPOINT" s3 cp "$DUMP" "s3://$BACKUP_BUCKET/$KEY" > /dev/null
echo "backup.sh: uploaded $KEY"

# Cutoff as a UTC timestamp. GNU/busybox date takes -d @epoch; BSD date takes -r epoch.
NOW=$(date -u +%s)
CUTOFF_EPOCH=$((NOW - RETENTION_DAYS * 86400))
CUTOFF=$(date -u -d "@$CUTOFF_EPOCH" +%Y-%m-%dT%H:%M:%S 2>/dev/null || date -u -r "$CUTOFF_EPOCH" +%Y-%m-%dT%H:%M:%S)

LIST="$WORK/list"
aws --endpoint-url "$ENDPOINT" s3api list-objects-v2 --bucket "$BACKUP_BUCKET" --prefix backups/ \
  --query 'Contents[].[Key,LastModified]' --output text > "$LIST"

while read -r key modified; do
  case "$key" in
    backups/*) ;;
    *) continue ;;
  esac
  # LastModified looks like 2026-12-01T03:00:12+00:00. The first 19 characters compare as text.
  stamp=$(printf '%s' "$modified" | cut -c1-19)
  oldest=$(printf '%s\n%s\n' "$stamp" "$CUTOFF" | LC_ALL=C sort | head -n 1)
  if [ "$oldest" = "$stamp" ] && [ "$stamp" != "$CUTOFF" ]; then
    aws --endpoint-url "$ENDPOINT" s3api delete-object --bucket "$BACKUP_BUCKET" --key "$key" > /dev/null
    echo "backup.sh: deleted $key (older than $RETENTION_DAYS days)"
  fi
done < "$LIST"
