#!/bin/sh
# Points a portless name at the app's current host port. The name is the first argument, then PORTLESS_NAME,
# then citations-needed. Tilt passes the name for each checkout (see Tiltfile).
# The app publishes a random 127.0.0.1 port (see compose.yaml). Tilt runs this once the app is up, but it does
# not rerun when the app is recreated on a new port: run it again by hand (or trigger the portless resource).
# The portless system service on port 443 runs the proxy with HTTPS, so nothing here starts it.
# A worker sets PORTLESS_NAME (for example wP.app.citations-needed) to get its own https://<name>.localhost.
set -eu
# The proxy listens on port 443, which the system service owns, so this script needs no sudo and starts nothing.
export PORTLESS_PORT=${PORTLESS_PORT:-443}
cd "$(dirname "$0")/.."
port=$(docker compose -f compose.yaml port app 3000) || { echo "app has no published port; is the stack running?" >&2; exit 1; }
port=${port##*:}
case "$port" in
  ''|*[!0-9]*) echo "could not read the app port: $port" >&2; exit 1 ;;
esac
name=${1:-${PORTLESS_NAME:-citations-needed}}
portless alias "$name" "$port"
echo "$name.localhost -> 127.0.0.1:$port"
