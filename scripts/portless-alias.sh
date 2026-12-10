#!/bin/sh
# Points the portless name citations-needed at the app's current host port.
# The app publishes a random 127.0.0.1 port (see compose.yaml), so this runs after each app start.
# Start the proxy once with `portless proxy start`; this script does not start it.
set -eu
cd "$(dirname "$0")/.."
port=$(docker compose -f compose.yaml port app 3000 | awk -F: '{print $NF}')
portless alias citations-needed "$port"
echo "citations-needed.localhost -> 127.0.0.1:$port"
