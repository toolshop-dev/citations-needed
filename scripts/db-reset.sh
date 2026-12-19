#!/bin/sh
# Clears this checkout's database and seeds it again. The db-reset Tilt resource runs it, on request only.
# It stops the app and migrate containers too, so start them again from the Tilt UI after it finishes.
#
# On a worktree, db-reset runs the reset at once. On the main checkout it needs a confirmation first: the
# db-reset-request resource runs `scripts/db-reset.sh --request`, which prints the checkout name, path and pgdata
# volume names and records them in the request file, $(git rev-parse --git-common-dir)/db-reset-request. Then db-reset
# runs only if the recorded request matches the checkout and its volumes as they are then. It removes the request
# before the destructive step, so one request allows one reset. A mismatch or a missing request refuses, and nothing
# is changed.
#
# What is guaranteed: the reset removes only the pgdata volume of this checkout's compose project. Before the
# destructive step it lists the containers that mount that volume, and it refuses if any of them was made from another
# checkout directory, or if none exists to show which checkout made the volume. Nothing is changed when it refuses.
# What is not guaranteed: the compose project name is the checkout directory's basename, so two checkouts with the same
# basename share one project, one pgdata volume and one Tilt stack. The refusal stops the reset from clearing the other
# checkout's volume, but it does not separate the two stacks. Renaming the project would orphan existing volumes, so
# that is a follow-up.
#
# It never removes a volume by name, never prunes, and never passes -p.
set -eu
cd "$(dirname "$0")/.."

mode=reset
if [ "$#" -gt 1 ]; then
  echo "usage: scripts/db-reset.sh [--request]" >&2
  exit 2
fi
case "${1:-}" in
  '') ;;
  --request) mode=request ;;
  *)
    echo "usage: scripts/db-reset.sh [--request]" >&2
    exit 2
    ;;
esac

# The same test as the Tiltfile: a worktree's git dir differs from the common dir. Outside git both are empty, which is main.
git_dir=$(git rev-parse --git-dir 2>/dev/null || true)
git_common_dir=$(git rev-parse --git-common-dir 2>/dev/null || true)
main=0
if [ "$git_dir" = "$git_common_dir" ]; then
  main=1
fi
if [ "$main" -eq 1 ] && [ -z "$git_common_dir" ]; then
  echo "db-reset could not find this checkout's git directory, so it cannot record or check a request. Nothing was changed." >&2
  exit 1
fi
if [ "$mode" = request ] && [ "$main" -eq 0 ]; then
  echo "db-reset --request is for the main checkout only. A worktree needs no confirmation: run scripts/db-reset.sh without an argument. Nothing was changed." >&2
  exit 1
fi

request_file="$git_common_dir/db-reset-request"
if [ "$mode" = reset ] && [ "$main" -eq 1 ] && [ ! -f "$request_file" ]; then
  echo "db-reset refuses on the main checkout '$(pwd)', because no request is recorded. In the Tilt UI, trigger db-reset-request first, check the checkout and volume names it prints, then trigger db-reset. Nothing was changed." >&2
  exit 1
fi

# The compose project name, read from the resolved config. The config holds secrets, so only the name is kept.
project=$(docker compose -f compose.yaml config --format json | node -e 'let s = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", (d) => (s += d)); process.stdin.on("end", () => process.stdout.write(JSON.parse(s).name || ""))')
if [ -z "$project" ]; then
  echo "db-reset could not read the compose project name, so it cannot find this checkout's volume. Nothing was changed." >&2
  exit 1
fi

# This checkout's root, as the shell reports it and as the physical path. A container's working_dir label holds the
# path compose was run with, so either form matches this checkout.
root_logical=$(pwd)
root_physical=$(pwd -P)

# The manifest is what the request records and what the reset checks: the project, the checkout directory and each
# pgdata volume. Both sides build it here and read it back the same way, with $(...), which strips trailing newlines.
manifest="project=$project
checkout=$root_logical"

# A failed listing must refuse: an empty list would read as "no volume yet", and the reset would clear a volume it never showed.
pgdata_volumes=$(docker volume ls -q --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.volume=pgdata") || {
  echo "db-reset refuses: could not list this project's pgdata volumes with docker volume ls, so it cannot tell which volume the reset would clear. Nothing was changed." >&2
  exit 1
}
for volume in $pgdata_volumes; do
  # The trailing x keeps the output's final newline: $(...) would strip an empty last line, which is a container with no label.
  owners_raw=$(docker ps -a --filter "volume=$volume" --format '{{.Label "com.docker.compose.project.working_dir"}}' && printf x) || {
    echo "db-reset refuses: could not read the containers that mount volume $volume, so it cannot tell which checkout made it. Nothing was changed." >&2
    exit 1
  }
  owners=${owners_raw%x}
  if [ -z "$owners" ]; then
    echo "db-reset refuses: volume $volume has no container to show which checkout made it. Run 'docker compose -f compose.yaml up -d db' from this checkout, then run db-reset again. Nothing was changed." >&2
    exit 1
  fi
  # A container with no working_dir label prints an empty line. Its checkout is unknown, so it is refused like another checkout.
  if printf '%s' "$owners" | grep -qx ''; then
    echo "db-reset refuses: volume $volume is mounted by a container with no checkout label, so its checkout is unknown. This checkout is '$root_logical'. Nothing was changed." >&2
    exit 1
  fi
  other=$(printf '%s\n' "$owners" | grep -vxF -e "$root_logical" -e "$root_physical" | head -n 1 || true)
  if [ -n "$other" ]; then
    echo "db-reset refuses: volume $volume belongs to another checkout, made from '$other'. This checkout is '$root_logical'. Nothing was changed." >&2
    exit 1
  fi
  manifest="$manifest
volume=$volume"
done

if [ "$mode" = request ]; then
  printf '%s\n' "$manifest" > "$request_file"
  echo "db-reset request recorded for the main checkout '$(basename "$root_logical")' at $root_logical."
  echo "The reset will clear these pgdata volumes, and no others:"
  volumes=$(printf '%s\n' "$manifest" | sed -n 's/^volume=//p')
  if [ -z "$volumes" ]; then
    echo "  (none: there is no pgdata volume yet, so the reset creates the database)"
  else
    printf '%s\n' "$volumes" | sed 's/^/  /'
  fi
  echo "Trigger db-reset in the Tilt UI to clear and seed this checkout's database. Nothing has been cleared yet."
  exit 0
fi

if [ "$main" -eq 1 ]; then
  recorded=$(cat "$request_file")
  if [ "$recorded" != "$manifest" ]; then
    echo "db-reset refuses: the recorded request for the main checkout does not match this checkout's current volumes, so nothing was changed. Trigger db-reset-request again, then db-reset." >&2
    exit 1
  fi
  # The request is used up before the destructive step, so a failed reset needs a new request.
  rm -f "$request_file"
fi

docker compose -f compose.yaml down -v
docker compose -f compose.yaml up -d --wait db
docker compose -f compose.yaml run --rm migrate
docker compose -f compose.yaml run --rm --no-deps migrate node dist/db/seed.js
