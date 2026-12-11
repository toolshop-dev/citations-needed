#!/bin/sh
# Starts Tilt on a free TCP port, so two checkouts can run Tilt at once, and prints the Tilt UI URL.
# The port is the first one from TILT_START_PORT (default 10350) with nothing listening on 127.0.0.1 and no other
# tilt-up run holding it. A hold is a lock directory per port under TILT_PORT_LOCK_DIR (default
# ${TMPDIR:-/tmp}/citations-needed-tilt-ports), holding the pid of the run that took it. The probe alone is not enough:
# two runs started together would both see the port free before either Tilt listens.
# Every change to a lock directory (taking a port, reclaiming a stale one) is made under the reclaim lock, the file
# TILT_PORT_LOCK_DIR/.reclaim, which holds the pid of its holder. It is made with ln from a file that already holds the
# pid, so it is never seen empty. Under it a lock directory is never seen without its pid. A lock whose pid is empty,
# not a number, 0 or dead is stale: it is reclaimed under the reclaim lock, after the pid is read again there. A reclaim
# lock that is empty, not a number, or names a dead pid is stale too, and is cleared by clear_stale_mutex.
# Clearing takes the gate TILT_PORT_LOCK_DIR/.reclaim-clear.<pid>, named by the dead pid the reclaim lock names (or
# .reclaim-clear.invalid for any other content). ln makes the gate from a file holding the clearing run's pid, so one
# run at a time holds it. Under the gate the reclaim lock is removed only if it still has the content that was read.
# A gate whose owner is alive is never removed or moved. A gate is removed only after its owner is read as dead through
# the claim name TILT_PORT_LOCK_DIR/.reclaim-clear-stale.<pid>: ln links the gate under that name, which only one run at
# a time can do, and the gate's name is removed only by the run holding that claim. The only name a run unlinks while
# the gate's owner is alive is its own claim name, which it made a moment before. An empty gate or a gate that is a
# directory (an older version left one) is cleared too: a directory is removed with rmdir, which never removes a file.
# Limit: a run killed in the two commands between linking a gate under its claim and removing the gate leaves both names,
# and then that gate blocks reclaim of its pid until someone removes both by hand. A run killed anywhere else (by SIGKILL,
# which no trap sees) while it holds the reclaim lock or a gate blocks other runs only until its pid is seen dead.
# Pid reuse by the OS can make a dead owner look alive, which only delays a reclaim.
# Tilt runs as a background child in this script's own process group, with no job control (set -m), so Tilt can read
# the terminal. With job control Tilt would be in a group of its own, which the terminal treats as background: a read
# from the terminal stops it with SIGTTIN. Tilt's stdin is this script's (<&0), because a background job of a
# non-interactive sh otherwise gets /dev/null. Ctrl-C reaches Tilt through the terminal's foreground group. TERM, INT and
# HUP sent to this script alone are forwarded to Tilt by pid. A non-interactive sh starts a background job with INT
# ignored, and a shell cannot re-enable it, so forwarded INT reaches only a Tilt that installs an INT handler, as Tilt
# does. The script waits for Tilt and exits with its status. The EXIT trap removes this run's lock once Tilt has exited.
# TILT_PORT, when set, is used instead of the search. It is refused if it is not a port number, if something already
# listens on it, or if another run holds it. TILT_START_PORT is checked the same way. No port above 65535 is probed.
# A --port argument is refused: tilt takes the last --port it is given, so it would replace the port the script locked.
# A bare argument that is all digits is refused too: `npm run up --port 9999` makes npm take --port and pass on 9999.
# Other arguments go to tilt up unchanged, so npm arguments must come after `--`.
# Test hook only: TILT_UP_TEST_RECLAIM_PAUSE=<seconds> makes a run that has read a dead pid sleep before it reclaims,
# while it holds the reclaim lock, so a test can hold that window open. Nothing else sets it.
set -eu
# Tilt takes the last --port it is given, so a --port here would replace the port the script checked and locked.
for arg in "$@"; do
  case $arg in
    --port|--port=*)
      echo "tilt-up.sh: pass a port with TILT_PORT, not --port" >&2
      exit 1
      ;;
    ''|*[!0-9]*) ;;
    *)
      echo "tilt-up.sh: the argument '$arg' is a port, and a port goes in TILT_PORT: TILT_PORT=$arg npm run up. npm run up takes arguments after --, for example npm run up -- --stream=false" >&2
      exit 1
      ;;
  esac
done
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

# Exits 1 unless $2 is a port number: digits only, no leading zero, from 1 to 65535. $1 names the variable in the message.
check_port() {
  case $2 in
    ''|0*|*[!0-9]*) ;;
    *)
      # The length check comes first, so the numeric test cannot overflow.
      if [ "${#2}" -le 5 ] && [ "$2" -le 65535 ]; then
        return 0
      fi
      ;;
  esac
  echo "$1 must be a port number from 1 to 65535, got '$2'" >&2
  exit 1
}

start=${TILT_START_PORT:-10350}
check_port TILT_START_PORT "$start"
explicit=${TILT_PORT:-}
if [ -n "$explicit" ]; then
  check_port TILT_PORT "$explicit"
fi
# The search gives up after 100 ports, as storybook.sh does, and never goes past 65535.
last=$((start + 99))
if [ "$last" -gt 65535 ]; then
  last=65535
fi

lock_root=${TILT_PORT_LOCK_DIR:-${TMPDIR:-/tmp}/citations-needed-tilt-ports}
mutex=$lock_root/.reclaim
lock_dir=
mutex_held=
gate_held=
claim_held=
# Removes this run's lock, the reclaim lock if this run holds it, a clearing gate this run holds, and a claim name it made
# to check a gate. Set by the EXIT trap.
release() {
  if [ -n "$lock_dir" ]; then
    rm -rf "$lock_dir"
  fi
  if [ -n "$mutex_held" ]; then
    rm -f "$mutex"
  fi
  if [ -n "$gate_held" ]; then
    rm -f "$gate_held"
  fi
  if [ -n "$claim_held" ]; then
    rm -f "$claim_held"
  fi
}
trap release EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
mkdir -p "$lock_root"

# A port is taken when something accepts a connection on 127.0.0.1.
is_listening() {
  nc -z 127.0.0.1 "$1" >/dev/null 2>&1
}

# True when $1 is the pid of a live process. Empty, non-numeric, 0 and dead pids are not live.
live_pid() {
  case $1 in
    ''|0*|*[!0-9]*) return 1 ;;
  esac
  kill -0 "$1" 2>/dev/null
}

# Maps the content of the reclaim lock to the name of its gate: the dead pid it names, or invalid for any other content.
gate_key() {
  case $1 in
    ''|*[!0-9]*) echo invalid ;;
    *) echo "$1" ;;
  esac
}

# Clears a gate that this run does not hold, for the key $1, without removing a gate whose owner is alive. A directory gate
# is removed with rmdir, which never removes a file. A file gate is linked under the claim name with ln, which fails while
# another run holds the claim, so one run at a time does this for the key. The owner is read through the claim. The gate's
# name changes only when it is removed, and only the claim holder removes it, so the file read through the claim is the
# file that is removed. A live owner leaves the gate alone, and this run removes only its own claim name.
recover_gate() {
  gate=$lock_root/.reclaim-clear.$1
  claim=$lock_root/.reclaim-clear-stale.$1
  if [ -d "$gate" ]; then
    rmdir "$gate" 2>/dev/null || true
    return 0
  fi
  if ! ln "$gate" "$claim" 2>/dev/null; then
    return 0
  fi
  claim_held=$claim
  owner=$(cat "$claim" 2>/dev/null) || owner=
  if live_pid "$owner"; then
    rm -f "$claim"
    claim_held=
    return 0
  fi
  # The owner is dead, or the gate is empty. Remove the gate, then the claim.
  rm -f "$gate"
  rm -f "$claim"
  claim_held=
}

# Clears the reclaim lock if it still has the stale content $1 that take_mutex read (a dead pid, or empty or not a number).
# Only the run that holds the gate for that content removes it. Under the gate the lock is removed only if it still has that
# content, so a live holder that took the lock meanwhile is never removed.
clear_stale_mutex() {
  key=$(gate_key "$1")
  gate=$lock_root/.reclaim-clear.$key
  if [ -d "$gate" ]; then
    recover_gate "$key"
    return 0
  fi
  gate_tmp=$lock_root/.reclaim-clear-new.$$
  echo $$ > "$gate_tmp"
  if ! ln "$gate_tmp" "$gate" 2>/dev/null; then
    rm -f "$gate_tmp"
    recover_gate "$key"
    return 0
  fi
  rm -f "$gate_tmp"
  gate_held=$gate
  if [ -f "$mutex" ] && [ "$(cat "$mutex" 2>/dev/null)" = "$1" ]; then
    rm -f "$mutex"
  fi
  rm -f "$gate"
  gate_held=
}

# Takes the reclaim lock. It is a file made by ln from a temp file that already holds this run's pid, and ln fails when
# the file exists. A holder that is no longer live is cleared by clear_stale_mutex. Gives up after 10 seconds.
take_mutex() {
  tmp=$lock_root/.reclaim-new.$$
  echo $$ > "$tmp"
  tries=0
  until ln "$tmp" "$mutex" 2>/dev/null; do
    owner=$(cat "$mutex" 2>/dev/null) || owner=
    if ! live_pid "$owner"; then
      clear_stale_mutex "$owner"
    fi
    tries=$((tries + 1))
    if [ "$tries" -gt 200 ]; then
      rm -f "$tmp"
      echo "could not take the Tilt port lock within 10 seconds, so tilt was not started" >&2
      exit 1
    fi
    sleep 0.05
  done
  rm -f "$tmp"
  mutex_held=1
}

# Releases the reclaim lock this run holds.
drop_mutex() {
  rm -f "$mutex"
  mutex_held=
}

# Takes the lock for port $1 for this run. Returns 1 when a live run holds it. All of it runs under the reclaim lock.
take_lock() {
  dir=$lock_root/$1
  take_mutex
  if mkdir "$dir" 2>/dev/null; then
    lock_dir=$dir
    echo $$ > "$dir/pid"
    drop_mutex
    return 0
  fi
  owner=$(cat "$dir/pid" 2>/dev/null) || owner=
  if live_pid "$owner"; then
    drop_mutex
    return 1
  fi
  # Stale: the pid is empty, not a number, 0, or dead. The test hook sleeps here, inside the window the reclaim lock closes.
  if [ -n "${TILT_UP_TEST_RECLAIM_PAUSE:-}" ]; then
    sleep "$TILT_UP_TEST_RECLAIM_PAUSE"
  fi
  rm -rf "$dir"
  mkdir "$dir"
  lock_dir=$dir
  echo $$ > "$dir/pid"
  drop_mutex
  return 0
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
  port=$start
  until ! is_listening "$port" && take_lock "$port"; do
    port=$((port + 1))
    if [ "$port" -gt "$last" ]; then
      echo "no free port from $start to $last for Tilt" >&2
      exit 1
    fi
  done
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

child=
# Passes signal $1 on to Tilt. Before Tilt has started there is nothing to pass it to, so the script stops.
forward() {
  if [ -z "$child" ]; then
    exit 1
  fi
  signal_tree "$child" "$1"
}

echo "Tilt UI: http://localhost:$port"
trap 'forward TERM' TERM
trap 'forward INT' INT
trap 'forward HUP' HUP
tilt up --port "$port" "$@" <&0 &
child=$!
# A trapped signal ends a wait early, while Tilt is still up, so keep waiting until Tilt has really exited.
while :; do
  status=0
  wait "$child" 2>/dev/null || status=$?
  if ! kill -0 "$child" 2>/dev/null; then
    break
  fi
done
exit "$status"
