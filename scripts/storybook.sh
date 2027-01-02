#!/bin/sh
# Runs Storybook on the first free port from 6006 up, and points the Portless name at that port.
# The name is the first argument and is registered as given, so it is the full name: storybook.citations-needed for the
# main checkout or k3fq0xa9.storybook.citations-needed for a worktree with ID k3fq0xa9 (Tilt passes it, see Tiltfile). No prefix is added.
# The alias is registered only once this checkout's own Storybook owns the port, so a second checkout that picked the
# same port at the same moment leaves no alias rather than one that serves the other checkout's Storybook.
# With no name, Storybook still runs on the free port, but no Portless alias is registered.
# STORYBOOK_START_PORT changes the first port tried (the tests use it). STORYBOOK_READY_TIMEOUT (default 120) is how
# many seconds Storybook has to start listening. Portless uses the system service's proxy on port 443; this script does not
# start the proxy (see scripts/portless-alias.sh).
# Storybook runs with --exact-port, so it never moves to a port other than the one the alias names.
set -eu
# Without nc every port would look free, so stop before any alias or npm call.
if ! command -v nc >/dev/null 2>&1; then
  echo "storybook.sh needs nc to find a free port, and nc is not on PATH" >&2
  exit 1
fi
export PORTLESS_PORT=${PORTLESS_PORT:-443}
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
if [ -z "$name" ]; then
  echo "Storybook on 127.0.0.1:$port (no Portless name, so no alias)"
  exec npm --prefix web run storybook -- -p "$port" --exact-port
fi

# Prints the pid $1 and every process below it, one per line.
process_tree() {
  echo "$1"
  for kid in $(pgrep -P "$1" 2>/dev/null || true); do
    process_tree "$kid"
  done
}

# Sends signal $2 to the process $1 and every process below it.
signal_tree() {
  for pid in $(process_tree "$1"); do
    kill -"$2" "$pid" 2>/dev/null || true
  done
}

# True when a listener on the port belongs to the Storybook process tree, not to another checkout's process.
own_port() {
  tree=$(process_tree "$child")
  for pid in $(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true); do
    if printf '%s\n' "$tree" | grep -qx "$pid"; then
      return 0
    fi
  done
  return 1
}

# Stops Storybook and everything below it, and reaps it.
stop_child() {
  signal_tree "$child" TERM
  wait "$child" 2>/dev/null || true
}

# Waits for Storybook and exits with its status. Used once it runs, and after a TERM or INT.
wait_for_child() {
  status=0
  wait "$child" 2>/dev/null || status=$?
  while kill -0 "$child" 2>/dev/null; do
    wait "$child" 2>/dev/null || status=$?
  done
  exit "$status"
}

# Job control gives the background job default signal handling (a plain background job ignores INT), so INT reaches it.
set -m
npm --prefix web run storybook -- -p "$port" --exact-port &
child=$!
signalled=
trap 'signalled=TERM; signal_tree "$child" TERM' TERM
trap 'signalled=INT; signal_tree "$child" INT' INT

timeout=${STORYBOOK_READY_TIMEOUT:-120}
waited=0
until own_port; do
  if [ -n "$signalled" ]; then
    wait_for_child
  fi
  if ! kill -0 "$child" 2>/dev/null; then
    wait "$child" 2>/dev/null || true
    echo "Storybook exited before it listened on 127.0.0.1:$port, so $name was not registered" >&2
    exit 1
  fi
  if [ "$waited" -ge "$timeout" ]; then
    stop_child
    echo "Storybook did not listen on 127.0.0.1:$port within ${timeout}s, so $name was not registered" >&2
    exit 1
  fi
  sleep 1
  waited=$((waited + 1))
done
if [ -n "$signalled" ]; then
  wait_for_child
fi
if ! portless alias "$name" "$port"; then
  echo "portless alias $name $port failed, so Storybook was stopped" >&2
  stop_child
  exit 1
fi
echo "$name.localhost -> 127.0.0.1:$port"
wait_for_child
