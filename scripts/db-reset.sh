#!/bin/sh
# Clears this checkout's database and seeds it again. The db-reset Tilt resource (worktrees) or button (main checkout) runs it.
# It stops the app and migrate containers too, so start them again from the Tilt UI after it finishes.
#
# On a worktree, db-reset runs at once with no arguments. On the main checkout it runs only with
# `--confirmed --project NAME`, which the Tilt db-reset button passes after its second click (the button needs
# requires_confirmation, so one click only asks). NAME is the compose project the button's label names; the script
# refuses unless the project it finds is NAME. A run on the main checkout with no confirmation refuses and changes nothing.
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

usage='usage: scripts/db-reset.sh [--confirmed --project NAME]'
confirmed=0
expect_project=''
case "$#" in
  0) ;;
  3)
    if [ "$1" != --confirmed ] || [ "$2" != --project ] || [ -z "$3" ]; then
      echo "$usage" >&2
      exit 2
    fi
    confirmed=1
    expect_project=$3
    ;;
  *)
    echo "$usage" >&2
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

if [ "$main" -eq 0 ] && [ "$confirmed" -eq 1 ]; then
  echo "db-reset --confirmed is for the main checkout only. A worktree needs no confirmation: run scripts/db-reset.sh without arguments. Nothing was changed." >&2
  exit 1
fi
if [ "$main" -eq 1 ] && [ "$confirmed" -eq 0 ]; then
  echo "db-reset refuses on the main checkout '$(pwd)', because it has not been confirmed. In the Tilt UI, click the db-reset button and then click it again to confirm. Nothing was changed." >&2
  exit 1
fi

# A worktree's app and migrate images are named for its worker ID, as the Tiltfile names them. Set APP_IMAGE here too, so a
# run by hand, outside Tilt, does not build or tag the shared citations-needed image (compose run builds when its image is
# missing). --create makes the ID the first time, as Tilt does. The main checkout keeps compose.yaml's default.
if [ "$main" -eq 0 ]; then
  worker=$(scripts/worker-id.sh --create) || exit 1
  APP_IMAGE=citations-needed-$worker
  export APP_IMAGE
fi

# The compose project name, read from the resolved config. The config holds secrets, so only the name is kept.
project=$(docker compose -f compose.yaml config --format json | node -e 'let s = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", (d) => (s += d)); process.stdin.on("end", () => process.stdout.write(JSON.parse(s).name || ""))')
if [ -z "$project" ]; then
  echo "db-reset could not read the compose project name, so it cannot find this checkout's volume. Nothing was changed." >&2
  exit 1
fi
if [ "$main" -eq 1 ] && [ "$project" != "$expect_project" ]; then
  echo "db-reset refuses: the confirmation named project '$expect_project', but this checkout's project is '$project'. Nothing was changed." >&2
  exit 1
fi

# This checkout's root, as the shell reports it and as the physical path. A container's working_dir label holds the
# path compose was run with, so either form matches this checkout.
root_logical=$(pwd)
root_physical=$(pwd -P)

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
done

if [ "$main" -eq 1 ]; then
  echo "db-reset clears checkout '$(basename "$root_logical")' at $root_logical, project '$project'."
  if [ -z "$pgdata_volumes" ]; then
    echo "  no pgdata volume exists yet, so the reset creates the database"
  else
    printf '%s\n' "$pgdata_volumes" | sed 's/^/  clears volume /'
  fi
fi

docker compose -f compose.yaml down -v
docker compose -f compose.yaml up -d --wait db
docker compose -f compose.yaml run --rm migrate
docker compose -f compose.yaml run --rm --no-deps migrate node dist/db/seed.js
