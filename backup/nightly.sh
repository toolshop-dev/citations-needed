#!/bin/sh
# Runs backup.sh at 03:00 UTC every day, forever. A failed run is logged and the loop carries on.
# Plain sleep, not cron: busybox cron does not pass the container's environment to jobs.
# BACKUP_SCRIPT overrides the script to run. NIGHTLY_CYCLES stops after that many runs (tests only; default 0 = forever).
set -eu

BACKUP_SCRIPT=${BACKUP_SCRIPT:-/usr/local/bin/backup.sh}
CYCLES=${NIGHTLY_CYCLES:-0}
TARGET=10800 # 03:00 UTC, in seconds after UTC midnight
runs=0

while :; do
  now=$(date -u +%s)
  wait=$(( (TARGET - now % 86400 + 86400) % 86400 ))
  # Exactly 03:00 right after a run means the next run is tomorrow, not now.
  [ "$wait" -gt 0 ] || wait=86400
  echo "nightly.sh: sleeping ${wait}s until 03:00 UTC"
  sleep "$wait"

  status=0
  "$BACKUP_SCRIPT" || status=$?
  stamp=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  if [ "$status" -eq 0 ]; then
    echo "nightly.sh: $stamp backup ok"
  else
    echo "nightly.sh: $stamp backup failed (exit $status); the next run is at 03:00 UTC" >&2
  fi

  runs=$((runs + 1))
  if [ "$CYCLES" -gt 0 ] && [ "$runs" -ge "$CYCLES" ]; then
    exit 0
  fi
done
