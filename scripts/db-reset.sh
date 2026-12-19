#!/bin/sh
# Clears this checkout's database and seeds it again. The db-reset Tilt resource runs it, on request only.
# It stops the app and migrate containers too, so start them again from the Tilt UI after it finishes.
#
# What is guaranteed: the reset removes only the pgdata volume of this checkout's compose project. Before the
# destructive step it lists the containers that mount that volume, and it refuses if any of them was made from another
# checkout directory, or if none exists to show which checkout made the volume. Nothing is changed when it refuses.
# What is not guaranteed: the compose project name is the checkout directory's basename, so two checkouts with the same
# basename share one project, one pgdata volume and one Tilt stack. The refusal stops the reset from clearing the other
# checkout's volume, but it does not separate the two stacks. Renaming the project would orphan existing volumes, so
# that is a follow-up.
#
# It never removes a volume by name, never prunes, and never passes -p. The main checkout is refused before docker runs.
set -eu
cd "$(dirname "$0")/.."

# The same test as the Tiltfile: a worktree's git dir differs from the common dir. Outside git both are empty, which is main.
git_dir=$(git rev-parse --git-dir 2>/dev/null || true)
git_common_dir=$(git rev-parse --git-common-dir 2>/dev/null || true)
if [ "$git_dir" = "$git_common_dir" ]; then
  echo "db-reset refuses to run on the main checkout, because it would clear the main checkout's database. Run it from a worktree." >&2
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

for volume in $(docker volume ls -q --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.volume=pgdata"); do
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
done

docker compose -f compose.yaml down -v
docker compose -f compose.yaml up -d --wait db
docker compose -f compose.yaml run --rm migrate
docker compose -f compose.yaml run --rm --no-deps migrate node dist/db/seed.js
