#!/bin/sh
# Prints this worktree's worker ID. Tilt uses it as the first label of the worktree's portless names and Storybook name,
# for example https://<id>.app.citations-needed.localhost.
#
# The ID is made once, for this worktree, and kept in .worker-id at the worktree root (git-ignored). The same ID is printed
# for as long as the worktree exists, across Tilt restarts, reloads and shells. Nothing else supplies it: no environment
# variable is read, and no tool's session or workspace ID is used. The main checkout has no ID.
#
#   scripts/worker-id.sh            print the ID. Never creates or changes a file.
#   scripts/worker-id.sh --create   print the ID, making .worker-id first if the worktree has none. Tilt uses this.
#
# An ID is 8 characters: a lowercase letter, then seven lowercase letters or digits, for example k3fq0xa9. It is a valid
# DNS label and a valid shell word. It is lowercase, which is how Portless stores names, so the name in a URL is exactly
# the name that gets registered. There are about 2 x 10^12 possible IDs, so two worktrees on one machine practically never
# get the same one.
#
# Creation is atomic. The new ID is written to a temporary file in the worktree, which is then hard-linked to .worker-id.
# A link fails when the name already exists, so two processes that race both end up with the same ID, and no reader sees
# a partly written file. An existing .worker-id is never overwritten: a file that does not hold a valid ID is refused.
#
# Exit status: 0 prints the ID. 1 refuses: the main checkout, no ID yet in print mode, or an invalid .worker-id. 2 is bad usage.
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

# True when $1 is an ID: 8 characters, the first a lowercase letter, and the rest lowercase letters or digits. A newline
# or any other character fails the test.
is_id() {
  case $1 in
    [a-z]???????) ;;
    *) return 1 ;;
  esac
  case $1 in
    *[!a-z0-9]*) return 1 ;;
  esac
  return 0
}

# Prints a new ID. The first character is a lowercase letter and the other seven are lowercase letters or digits. Each part
# draws random bytes and keeps the wanted ones, and loops so that a short draw is topped up.
new_id() {
  first=
  while [ -z "$first" ]; do
    first=$(head -c 256 /dev/urandom | tr -dc 'a-z' | head -c 1)
  done
  rest=
  while [ "${#rest}" -lt 7 ]; do
    rest=$(head -c 4096 /dev/urandom | tr -dc 'a-z0-9' | head -c 7)
  done
  printf '%s%s' "$first" "$rest"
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

attempts=0
while :; do
  if [ -e .worker-id ]; then
    id=$(cat .worker-id 2>/dev/null) || id=
    if is_id "$id"; then
      printf '%s\n' "$id"
      exit 0
    fi
    echo "worker-id.sh: .worker-id does not hold a worker ID (a lowercase letter, then seven lowercase letters or digits). It was left as it is. Delete it to get a new ID, once the stack is stopped." >&2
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
