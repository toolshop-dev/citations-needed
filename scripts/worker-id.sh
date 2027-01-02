#!/bin/sh
# Prints this worktree's worker ID. Tilt uses it for the worktree's portless names and Storybook name, for example
# https://<id>.app.citations-needed.localhost.
#
# The ID is HERDR_WORKSPACE_ID when that is set, as it is under herdr. Otherwise the worktree has its own ID, stored in
# .worker-id at the worktree root (git-ignored). It is made the first time it is asked for with --create, and it is
# reused for as long as the worktree exists. The main checkout has no ID.
#
#   scripts/worker-id.sh            print the ID. Never creates or changes a file.
#   scripts/worker-id.sh --create   print the ID, making .worker-id first if the worktree has none. Tilt uses this.
#
# A generated ID is w followed by 10 uppercase letters or digits, for example w + ten of A-Z and 0-9. herdr's IDs are
# short (w0, w1, wP, w1v), so a generated ID is longer than any of them and cannot equal one. It is a valid portless
# label (portless lowercases names, and the ID has no other characters), a valid part of a shell command, and, in
# lowercase, a valid Docker image or project suffix.
#
# Creation is atomic. The new ID is written to a temporary file in the worktree, which is then hard-linked to .worker-id.
# A link fails when the name already exists, so two processes that race both end up with the same ID, and no reader sees
# a partly written file. An existing .worker-id is never overwritten: a file that does not hold a valid ID is refused.
#
# Exit status: 0 prints the ID. 1 refuses: the main checkout, no ID yet in print mode, or an invalid ID. 2 is bad usage.
set -eu
LC_ALL=C
export LC_ALL

usage() {
  echo "usage: scripts/worker-id.sh [--create]" >&2
  exit 2
}
case ${1:-} in
  '') create=0 ;;
  --create) create=1 ;;
  *) usage ;;
esac
if [ $# -gt 1 ]; then
  usage
fi

cd "$(dirname "$0")/.."

# The same test as the Tiltfile and db-reset.sh: a worktree's git dir differs from the common dir. Outside git both are
# empty, which counts as the main checkout.
git_dir=$(git rev-parse --git-dir 2>/dev/null || true)
git_common_dir=$(git rev-parse --git-common-dir 2>/dev/null || true)
if [ -z "$git_dir" ] || [ "$git_dir" = "$git_common_dir" ]; then
  echo "worker-id.sh: the main checkout has no worker ID. Run this in a worktree." >&2
  exit 1
fi

# True when $1 is one or more characters, all of them A-Z or 0-9. A newline or any other character fails the test.
only_id_characters() {
  case $1 in
    '') return 1 ;;
    *[!A-Z0-9]*) return 1 ;;
  esac
  return 0
}

# True when $1 is a herdr-style ID, which the Tiltfile also accepts: w, then at least one of A-Z or 0-9.
is_herdr_id() {
  case $1 in
    w?*) only_id_characters "${1#w}" ;;
    *) return 1 ;;
  esac
}

# True when $1 is a generated ID: w, then exactly 10 of A-Z or 0-9.
is_generated_id() {
  case $1 in
    w*) ;;
    *) return 1 ;;
  esac
  rest=${1#w}
  [ "${#rest}" -eq 10 ] && only_id_characters "$rest"
}

# Prints a new generated ID. It draws random bytes and keeps the A-Z and 0-9 ones, so the loop covers a short draw.
new_id() {
  body=
  while [ "${#body}" -lt 10 ]; do
    body=$(head -c 4096 /dev/urandom | tr -dc 'A-Z0-9' | head -c 10)
  done
  printf 'w%s' "$body"
}

# Writes a new ID to a temporary file and links it to .worker-id. The link fails when .worker-id exists, so only one
# caller's ID becomes the file. Returns 0 when this call made the file, 1 when it already existed.
try_create() {
  tmp=$(mktemp .worker-id.XXXXXX) || {
    echo "worker-id.sh: could not make a temporary file in the worktree" >&2
    exit 1
  }
  printf '%s\n' "$(new_id)" > "$tmp"
  if ln "$tmp" .worker-id 2>/dev/null; then
    rm -f "$tmp"
    return 0
  fi
  rm -f "$tmp"
  return 1
}

# A herdr ID in the environment wins. It is checked as the Tiltfile checks it, and it is not stored anywhere.
if [ -n "${HERDR_WORKSPACE_ID:-}" ]; then
  if ! is_herdr_id "$HERDR_WORKSPACE_ID"; then
    echo "worker-id.sh: HERDR_WORKSPACE_ID must start with a lowercase w, then uppercase letters or digits, because it becomes part of a portless name and a shell command." >&2
    exit 1
  fi
  printf '%s\n' "$HERDR_WORKSPACE_ID"
  exit 0
fi

attempts=0
while :; do
  if [ -e .worker-id ]; then
    id=$(cat .worker-id 2>/dev/null) || id=
    if is_generated_id "$id"; then
      printf '%s\n' "$id"
      exit 0
    fi
    echo "worker-id.sh: .worker-id does not hold a worker ID (w, then 10 uppercase letters or digits). It was left as it is. Delete it to get a new ID, once the stack is stopped." >&2
    exit 1
  fi
  if [ "$create" -eq 0 ]; then
    echo "worker-id.sh: this worktree has no worker ID yet. npm run up, or scripts/worker-id.sh --create, makes one." >&2
    exit 1
  fi
  attempts=$((attempts + 1))
  if [ "$attempts" -gt 5 ]; then
    echo "worker-id.sh: could not create .worker-id in the worktree" >&2
    exit 1
  fi
  # Another process may have made the file in the meantime. Either way, the next pass reads it.
  try_create || true
done
