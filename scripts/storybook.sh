#!/bin/sh
# Runs Storybook on the first free port from 6006 up, and points storybook.<name> at that port through Portless.
# The name is the first argument, for example citations-needed or wP.citations-needed (Tilt passes it, see Tiltfile).
# With no name, Storybook still runs on the free port, but no Portless alias is registered.
# STORYBOOK_START_PORT changes the first port tried (the tests use it). Portless uses the proxy on 1355; this script
# does not start the proxy (see scripts/portless-alias.sh).
# Storybook runs with --exact-port, so it never moves to a port other than the one the alias names.
set -eu
# Without nc every port would look free, so stop before any alias or npm call.
if ! command -v nc >/dev/null 2>&1; then
  echo "storybook.sh needs nc to find a free port, and nc is not on PATH" >&2
  exit 1
fi
export PORTLESS_PORT=${PORTLESS_PORT:-1355}
cd "$(dirname "$0")/.."
start=${STORYBOOK_START_PORT:-6006}
port=$start
# A port is taken when something accepts a connection on 127.0.0.1. Give up after 100 ports.
while nc -z 127.0.0.1 "$port" >/dev/null 2>&1; do
  port=$((port + 1))
  if [ "$port" -ge $((start + 100)) ]; then
    echo "no free port from $start to $((port - 1)) for Storybook" >&2
    exit 1
  fi
done
name=${1:-}
if [ -n "$name" ]; then
  portless alias "storybook.$name" "$port"
  echo "storybook.$name.localhost -> 127.0.0.1:$port"
else
  echo "Storybook on 127.0.0.1:$port (no Portless name, so no alias)"
fi
exec npm --prefix web run storybook -- -p "$port" --exact-port
