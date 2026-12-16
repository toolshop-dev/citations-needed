#!/bin/sh
# Prints the 127.0.0.1 host port for the app, which Tilt passes to compose.yaml as APP_HOST_PORT.
# A running app keeps the port it already publishes, so a recreated or reloaded app does not move. Otherwise the
# first free port from APP_PORT_START (default 3100) is printed, and another checkout's app on a port is skipped.
# Docker failures are silent, so a stopped Docker falls back to a free port. Needs nc on PATH.
set -eu
cd "$(dirname "$0")/.."
published=$(docker compose -f compose.yaml port app 3000 2>/dev/null || true)
port=${published##*:}
case "$port" in
  ''|*[!0-9]*) ;;
  *) echo "$port"; exit 0 ;;
esac
# Without nc every port would look free, so stop before printing a guess.
if ! command -v nc >/dev/null 2>&1; then
  echo "app-port.sh needs nc to find a free port, and nc is not on PATH" >&2
  exit 1
fi
start=${APP_PORT_START:-3100}
port=$start
# A port is taken when something accepts a connection on 127.0.0.1. Give up after 100 ports.
while nc -z 127.0.0.1 "$port" >/dev/null 2>&1; do
  port=$((port + 1))
  if [ "$port" -ge $((start + 100)) ]; then
    echo "no free port from $start to $((port - 1)) for the app" >&2
    exit 1
  fi
done
echo "$port"
