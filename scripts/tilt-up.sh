#!/bin/sh
# Starts Tilt on a free TCP port, so two checkouts can run Tilt at once, and prints the Tilt UI URL.
# The port is the first one from TILT_START_PORT (default 10350) with nothing listening on 127.0.0.1 and no other
# tilt-up run holding it.
# A port is held by an OS-level exclusive lock on the file TILT_PORT_LOCK_DIR/<port> (default
# ${TMPDIR:-/tmp}/citations-needed-tilt-ports; an empty TILT_PORT_LOCK_DIR counts as unset). The tool is lockf(1), which macOS has; flock(1), which Linux usually has,
# is used only where lockf is absent. The script opens the port's file on fd 9 and asks for the lock without waiting. If
# another open file holds it, the port is taken and the search moves on. Nothing is written into the file: it holds no pid
# and no state, so there is nothing to clean up by hand. Lock files must not be deleted or replaced while a run holds them: the
# lock is on the path TILT_PORT_LOCK_DIR/<port>, so if that file is unlinked or replaced, a second run can take the same port
# until the first run's Tilt binds, and the probe covers that Tilt once it listens.
# The kernel releases the lock when the process holding it exits or is killed, with any signal, SIGKILL included. A killed
# run leaves an empty file per port, which holds no lock, and the next run can take that port at once. The script holds the
# lock for as long as its tilt runs, and the lock is released when the script exits, which is after tilt has exited. Tilt is
# started with fd 9 closed (9>&-), so only the script holds the lock, and no child that tilt starts (for example a Storybook
# started by serve_cmd) can keep the port locked after tilt has gone. A script killed while its tilt is still running releases
# the lock, and a Tilt still listening on the port is then refused by the probe, which is the guarantee that matters.
# Why the probe plus the lock is enough: the script holds a port's lock from before it starts its Tilt until the script
# exits, and the script exits after its Tilt has. A later run therefore either finds the port listening on the probe, or
# finds the lock taken. The probe is still needed for a Tilt that this script did not start. The window that remains for a
# Tilt this script did not start is a Tilt started without this script (for example a bare `tilt up` on 10350) that has not yet bound its port when the probe
# runs: the probe sees nothing, and no lock exists for it. A Tilt that binds only ::1 is not seen by the probe either. Two
# Tilts can coexist on one port only if one binds ::1 and the other 127.0.0.1; otherwise the second fails to bind.
# A second window the lock cannot close: the script is killed after its Tilt starts but before the Tilt binds its port. The
# lock goes with the script and the probe sees nothing yet, so a second run can start a second Tilt on that port. This is
# accepted by design, and the test "a script killed before its Tilt listens: in that window a second run takes the port"
# pins that behaviour.
# Tilt runs as a background child in this script's own process group, without job control (no set -m), so Tilt can read
# the terminal, but only while this script is a foreground job. Run `npm run up` in the foreground, not with `&` from an
# interactive shell: a script backgrounded from such a shell is in a background group, and a terminal read or terminal mode
# change stops it (SIGTTIN or SIGTTOU), so the script stops with it. With job control Tilt would be in a group of its own,
# which the terminal treats as background: a read from the terminal stops it with SIGTTIN. Tilt's stdin is this script's
# (passed on fd 3), because a background job of a non-interactive sh otherwise gets /dev/null. A plain <&0 is not enough:
# dash, which is /bin/sh on Ubuntu, points stdin at /dev/null before it applies that redirection.
# TERM and HUP sent to this script are forwarded to Tilt and its descendants by pid (not under nohup, which ignores HUP).
# INT is forwarded the same way, but only when this script is not in the terminal's foreground process group
# (its pgid differs from the terminal's tpgid, as read by ps). In that group the terminal sends Ctrl-C to Tilt and to this
# script together, so forwarding would give Tilt a second INT. The consequence: an INT sent to this script alone while it
# is the foreground job is not forwarded, so use TERM for that. A background job of a non-interactive shell starts with
# INT ignored, and a shell cannot trap an ignored signal, so such a script never sees INT. The script waits for Tilt and
# exits with its status. A TERM, INT or HUP that arrives after tilt is started in the background but before `child=$!`
# records its pid makes forward() exit 1 with Tilt still running and the port lock released; this window is not closed.
# An empty TILT_PORT, TILT_START_PORT or TILT_PORT_LOCK_DIR counts as unset. A non-empty TILT_PORT is used instead of the
# search. It is refused if it is not a port number, if something already listens on it, if another run holds it, or if
# its lock file cannot be written. A non-empty TILT_START_PORT is validated as a port
# number, and the search skips busy ports rather than refusing them. No port above 65535 is probed.
# A --port argument is refused: tilt takes the last --port it is given, so it would replace the port the script locked.
# A bare argument that is all digits is refused too: `npm run up --port 9999` makes npm take --port and pass on 9999.
# Other arguments go to tilt up unchanged, so npm arguments must come after `--`.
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
      echo "tilt-up.sh: a bare number is refused ('$arg'); if it is a port, run TILT_PORT=$arg npm run up; if it is the value of a tilt flag, join the flag and its value with =, for example --flag=N, where --flag is the flag you meant, after --: npm run up -- --flag=N. npm run up takes arguments after --, for example npm run up -- --stream=false" >&2
      exit 1
      ;;
  esac
done
# Without nc every port would look free, without tilt there is nothing to start, and without lockf or flock a port cannot be
# held. Stop before any probe or lock.
if ! command -v nc >/dev/null 2>&1; then
  echo "tilt-up.sh needs nc to find a free port, and nc is not on PATH" >&2
  exit 1
fi
if ! command -v tilt >/dev/null 2>&1; then
  echo "tilt-up.sh needs tilt, and tilt is not on PATH" >&2
  exit 1
fi
if command -v lockf >/dev/null 2>&1; then
  lock_tool=lockf
elif command -v flock >/dev/null 2>&1; then
  lock_tool=flock
else
  echo "tilt-up.sh needs lockf or flock to hold a port, and neither is on PATH" >&2
  exit 1
fi
# A relative TILT_PORT_LOCK_DIR is the caller's, so make it absolute before the cd below moves the script to the repository root.
# npm runs the script from the repository root, sets npm_lifecycle_event, and sets INIT_CWD to the directory npm was run in,
# so under npm that is the caller's directory. A direct run may inherit INIT_CWD from an outer npm run, so INIT_CWD is used
# only when npm_lifecycle_event is set. Otherwise the caller's directory is $PWD.
case ${TILT_PORT_LOCK_DIR:-} in
  ''|/*) ;;
  *)
    caller=$PWD
    if [ -n "${npm_lifecycle_event:-}" ]; then
      caller=${INIT_CWD:-$PWD}
    fi
    TILT_PORT_LOCK_DIR=$caller/$TILT_PORT_LOCK_DIR
    ;;
esac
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
# Every port's lock file is made in this directory, so an unwritable one would fail on every port: check it once, here.
if ! mkdir -p "$lock_root" 2>/dev/null || [ ! -w "$lock_root" ]; then
  echo "tilt-up.sh cannot write port locks to $lock_root: set TILT_PORT_LOCK_DIR to a writable directory" >&2
  exit 1
fi
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

# A port is taken when something accepts a connection on 127.0.0.1.
is_listening() {
  nc -z 127.0.0.1 "$1" >/dev/null 2>&1
}

# Takes the lock for port $1 on fd 9, without waiting. Returns 1 when another open file holds it, and then closes fd 9. On
# success fd 9 stays open until this script exits. The tilt it starts is given no fd 9, so the lock is this script's alone.
# A lock file that cannot be opened for writing is an error, not a held port: the script exits, so the search does not move
# on to another port and hide a broken lock directory. The probe runs in a subshell, so a failed open prints nothing itself.
take_port() {
  if ! (: >>"$lock_root/$1") 2>/dev/null; then
    echo "tilt-up.sh cannot write the lock file $lock_root/$1: set TILT_PORT_LOCK_DIR to a writable directory or fix the file's mode" >&2
    exit 1
  fi
  exec 9>"$lock_root/$1"
  if [ "$lock_tool" = lockf ]; then
    if lockf -s -t 0 9; then
      return 0
    fi
  elif flock -n 9; then
    return 0
  fi
  exec 9>&-
  return 1
}

if [ -n "$explicit" ]; then
  port=$explicit
  if is_listening "$port"; then
    echo "TILT_PORT=$port: something already listens on 127.0.0.1:$port, so tilt was not started" >&2
    exit 1
  fi
  if ! take_port "$port"; then
    echo "TILT_PORT=$port: another tilt-up run holds that port, so tilt was not started" >&2
    exit 1
  fi
else
  port=$start
  until ! is_listening "$port" && take_port "$port"; do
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

# Passes INT on to Tilt, unless this script is in the terminal's foreground process group. There the terminal sends INT to
# every process in the group, Tilt included, so Tilt already has it, and a second one would be a second INT for Tilt.
# Outside that group (pgid differs from the terminal's tpgid, or there is no terminal, where ps reports tpgid 0) nothing else
# delivers INT to Tilt, so the script forwards it. An empty ps answer counts as "not known to be foreground" and forwards.
forward_int() {
  if [ -z "$child" ]; then
    exit 1
  fi
  pgid=$(ps -o pgid= -p $$ 2>/dev/null | tr -d ' ') || pgid=
  tpgid=$(ps -o tpgid= -p $$ 2>/dev/null | tr -d ' ') || tpgid=
  if [ -n "$pgid" ] && [ "$pgid" = "$tpgid" ]; then
    return 0
  fi
  forward INT
}

echo "Tilt UI: http://localhost:$port"
trap 'forward TERM' TERM
trap 'forward_int' INT
trap 'forward HUP' HUP
# Tilt starts with fd 9 closed, so only this script holds the port's lock, and the lock ends when the script exits.
exec 3<&0
tilt up --port "$port" "$@" <&3 3<&- 9>&- &
child=$!
exec 3<&-
# A trapped signal ends a wait early, while Tilt is still up, so keep waiting until Tilt has really exited.
while :; do
  status=0
  wait "$child" 2>/dev/null || status=$?
  if ! kill -0 "$child" 2>/dev/null; then
    break
  fi
done
exit "$status"
