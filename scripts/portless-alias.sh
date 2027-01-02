#!/bin/sh
# Points a portless name at the app's current host port. The name is the first argument, then PORTLESS_NAME,
# then citations-needed. Tilt passes the name for each checkout (see Tiltfile).
# The app publishes a 127.0.0.1 port that Tilt picks (see scripts/app-port.sh and compose.yaml). With --watch, this
# runs for as long as Tilt does: it polls the app's port every PORTLESS_WATCH_INTERVAL seconds (default 2) and aliases
# the name again whenever the port changes, so a recreated app is reached without a manual step. Without --watch
# it aliases once and exits; run that by hand to fix a stale alias.
# The portless system service on port 443 runs the proxy with HTTPS, so nothing here starts it.
# A worker sets PORTLESS_NAME (for example k3fq0xa9.app.citations-needed) to get its own https://<name>.localhost.
set -eu
# The proxy listens on port 443, which the system service owns, so this script needs no sudo and starts nothing.
export PORTLESS_PORT=${PORTLESS_PORT:-443}
cd "$(dirname "$0")/.."

# Prints the app's published host port, and returns 1 when it has none (or Docker is not running).
published_port() {
  published=$(docker compose -f compose.yaml port app 3000 2>/dev/null) || return 1
  port=${published##*:}
  case "$port" in
    ''|*[!0-9]*) return 1 ;;
  esac
  echo "$port"
}

watch=
if [ "${1:-}" = "--watch" ]; then
  watch=1
  shift
fi
name=${1:-${PORTLESS_NAME:-citations-needed}}

if [ -z "$watch" ]; then
  port=$(docker compose -f compose.yaml port app 3000) || { echo "app has no published port; is the stack running?" >&2; exit 1; }
  port=${port##*:}
  case "$port" in
    ''|*[!0-9]*) echo "could not read the app port: $port" >&2; exit 1 ;;
  esac
  portless alias "$name" "$port"
  echo "$name.localhost -> 127.0.0.1:$port"
  exit 0
fi

# Watch mode. The port last aliased, and the port whose alias last failed (so a failure is reported once).
interval=${PORTLESS_WATCH_INTERVAL:-2}
aliased=
failed=
sleeper=
# TERM and INT stop the wait at once and exit 0. The sleep runs in the background so the wait can be interrupted.
trap 'kill "$sleeper" 2>/dev/null || true; exit 0' TERM INT
while :; do
  if port=$(published_port); then
    if [ "$port" != "$aliased" ]; then
      if portless alias "$name" "$port"; then
        aliased=$port
        failed=
        echo "$name.localhost -> 127.0.0.1:$port"
      elif [ "$failed" != "$port" ]; then
        failed=$port
        echo "portless alias $name $port failed; will retry while the app is on port $port" >&2
      fi
    fi
  fi
  sleep "$interval" &
  sleeper=$!
  wait "$sleeper" 2>/dev/null || true
done
