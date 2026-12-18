#!/bin/sh
# Clears this checkout's database and seeds it again. The db-reset Tilt resource runs it, on request only.
# It stops the app and migrate containers too, so start them again from the Tilt UI after it finishes.
# The compose project name comes from the checkout's directory, so `down -v` removes only this checkout's pgdata volume.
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

docker compose -f compose.yaml down -v
docker compose -f compose.yaml up -d --wait db
docker compose -f compose.yaml run --rm migrate
docker compose -f compose.yaml run --rm --no-deps migrate node dist/db/seed.js
