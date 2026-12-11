#!/bin/sh
# Starts Tilt on a free TCP port, so two checkouts can run Tilt at once, and prints the Tilt UI URL.
# The port is the first one from TILT_START_PORT (default 10350) with nothing listening on 127.0.0.1 and no other
# tilt-up run holding it. The hold is a lock directory per port under TILT_PORT_LOCK_DIR (default
# ${TMPDIR:-/tmp}/citations-needed-tilt-ports), with the pid of its run in it. The probe alone is not enough: two runs
# started together would both see the port free before either Tilt listens. Tilt runs as a child, not exec, so the
# lock is removed after tilt exits, on INT and TERM too. A lock whose pid is dead is reclaimed.
# TILT_PORT, when set, is used instead, and refused if it is not a port number or something already listens on it.
# Other arguments go to tilt up unchanged.
set -eu
# Without nc every port would look free, and without tilt there is nothing to start, so stop before any probe or lock.
if ! command -v nc >/dev/null 2>&1; then
  echo "tilt-up.sh needs nc to find a free port, and nc is not on PATH" >&2
  exit 1
fi
if ! command -v tilt >/dev/null 2>&1; then
  echo "tilt-up.sh needs tilt, and tilt is not on PATH" >&2
  exit 1
fi
cd "$(dirname "$0")/.."

explicit=${TILT_PORT:-}
if [ -n "$explicit" ]; then
  # Digits only, at most five of them, and in range. The length check keeps the arithmetic test from overflowing.
  case $explicit in
    ''|*[!0-9]*) echo "TILT_PORT must be a port number from 1 to 65535, got '$explicit'" >&2; exit 1 ;;
  esac
  if [ "${#explicit}" -gt 5 ] || [ "$explicit" -lt 1 ] || [ "$explicit" -gt 65535 ]; then
    echo "TILT_PORT must be a port number from 1 to 65535, got '$explicit'" >&2
    exit 1
  fi
fi

start=${TILT_START_PORT:-10350}
lock_root=${TILT_PORT_LOCK_DIR:-${TMPDIR:-/tmp}/citations-needed-tilt-ports}
lock_dir=
# Removes this run's lock. Set by the EXIT trap, so it runs when tilt exits or the script is stopped.
release() {
  if [ -n "$lock_dir" ]; then
    rm -rf "$lock_dir"
  fi
}
trap release EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -p "$lock_root"

# A port is taken when something accepts a connection on 127.0.0.1.
is_listening() {
  nc -z 127.0.0.1 "$1" >/dev/null 2>&1
}

# Takes the lock for port $1 if no live run holds it. Returns 1 when another live run does.
take_lock() {
  dir="$lock_root/$1"
  if mkdir "$dir" 2>/dev/null; then
    echo $$ > "$dir/pid"
    lock_dir=$dir
    return 0
  fi
  owner=$(cat "$dir/pid" 2>/dev/null || true)
  # An empty pid file is a run still writing it, so the lock is live. A dead pid is a lock left behind.
  if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then
    rm -rf "$dir"
    if mkdir "$dir" 2>/dev/null; then
      echo $$ > "$dir/pid"
      lock_dir=$dir
      return 0
    fi
  fi
  return 1
}

if [ -n "$explicit" ]; then
  port=$explicit
  if is_listening "$port"; then
    echo "TILT_PORT=$port: something already listens on 127.0.0.1:$port, so tilt was not started" >&2
    exit 1
  fi
  if ! take_lock "$port"; then
    echo "TILT_PORT=$port: another tilt-up run holds that port, so tilt was not started" >&2
    exit 1
  fi
else
  # Give up after 100 ports, as storybook.sh does.
  port=$start
  until ! is_listening "$port" && take_lock "$port"; do
    port=$((port + 1))
    if [ "$port" -ge $((start + 100)) ]; then
      echo "no free port from $start to $((port - 1)) for Tilt" >&2
      exit 1
    fi
  done
fi

echo "Tilt UI: http://localhost:$port"
tilt up --port "$port" "$@"
