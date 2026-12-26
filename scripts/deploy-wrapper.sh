#!/bin/sh
# Deploy wrapper: the forced command for the deploy user on each host.
# Takes a commit SHA or tag, and the image digest the build pushed. Validates both, and runs the deploy playbook against this host
# (local connection). The deploy playbook's git task checks out that ref.
# Usage: deploy-wrapper.sh <commit-sha|tag> <image-digest>, or SSH_ORIGINAL_COMMAND set to the same two words.
# Ansible refuses to run without a UTF-8 locale. C.UTF-8 is installed by default on Ubuntu.
LC_ALL=C.UTF-8
export LC_ALL
set -eu

usage() {
  echo "usage: deploy-wrapper.sh <commit-sha|tag> <image-digest>" >&2
  exit 2
}

refuse() {
  echo "deploy-wrapper.sh: refusing: ref must be a lowercase 40-hex commit SHA or a tag name" >&2
  exit 2
}

# A commit SHA: exactly 40 lowercase hex digits.
is_sha() {
  case $1 in
    *[!0-9a-f]*) return 1 ;;
  esac
  [ "${#1}" -eq 40 ]
}

# Any string of hex digits of length 40, in any case: refused unless it is a lowercase SHA.
is_hex40_any_case() {
  case $1 in
    *[!0-9A-Fa-f]*) return 1 ;;
  esac
  [ "${#1}" -eq 40 ]
}

# A tag: 1 to 100 characters from A-Z a-z 0-9 . _ -, starting with a letter or digit, with no "..".
is_tag() {
  case $1 in
    [A-Za-z0-9]*) ;;
    *) return 1 ;;
  esac
  case $1 in
    *..*) return 1 ;;
    *[!A-Za-z0-9._-]*) return 1 ;;
  esac
  [ "${#1}" -le 100 ]
}

if [ -n "${SSH_ORIGINAL_COMMAND-}" ]; then
  [ "$#" -eq 0 ] || usage
  input=$SSH_ORIGINAL_COMMAND
else
  [ "$#" -eq 2 ] || usage
  # Each argument is checked on its own, so a space inside one cannot be taken as the separator.
  case $1$2 in
    *[[:space:]]*) usage ;;
  esac
  input="$1 $2"
fi

# No leading or trailing whitespace: a trailing newline or space is refused, not trimmed.
case $input in
  [[:space:]]*|*[[:space:]]) usage ;;
esac

# Split the input into words on space, tab and newline only, with globbing off,
# so the token count cannot change with the caller's environment.
tab=$(printf '\t')
nl='
'
IFS=" $tab$nl"
set -f
# shellcheck disable=SC2086
set -- $input
set +f
[ "$#" -eq 2 ] || usage
ref=$1
digest=$2
case $ref in
  -*) usage ;;
esac

if is_hex40_any_case "$ref" && ! is_sha "$ref"; then
  refuse
fi
if ! is_sha "$ref" && ! is_tag "$ref"; then
  refuse
fi

if ! command -v ansible-playbook >/dev/null 2>&1; then
  echo "deploy-wrapper.sh: ansible-playbook is not on PATH" >&2
  exit 127
fi

playbook=${DEPLOY_PLAYBOOK:-/home/deploy/citations-needed/ansible/deploy.yml}
playbook_dir=$(dirname "$playbook")

# The image digest: sha256 and 64 lowercase hex digits. The playbook pulls by this, not by tag.
case $digest in
  sha256:*) ;;
  *) echo "deploy-wrapper.sh: refusing: the digest must be sha256:<64 lowercase hex>" >&2; exit 2 ;;
esac
digest_hex=${digest#sha256:}
case $digest_hex in
  *[!0-9a-f]*) echo "deploy-wrapper.sh: refusing: the digest must be sha256:<64 lowercase hex>" >&2; exit 2 ;;
esac
[ "${#digest_hex}" -eq 64 ] || { echo "deploy-wrapper.sh: refusing: the digest must be sha256:<64 lowercase hex>" >&2; exit 2; }

# The ref must exist in this checkout's repository, and it must be a tag or a commit on origin/main.
# Branch names are refused, so the key can deploy only what has been tagged or merged to main.
repo=$(dirname "$playbook_dir")
if ! git -C "$repo" fetch --quiet --tags origin main >/dev/null 2>&1; then
  echo "deploy-wrapper.sh: refusing: could not fetch the repository" >&2
  exit 2
fi
if is_sha "$ref"; then
  if ! git -C "$repo" merge-base --is-ancestor "$ref" refs/remotes/origin/main 2>/dev/null; then
    echo "deploy-wrapper.sh: refusing: commit $ref is not on origin/main" >&2
    exit 2
  fi
elif ! git -C "$repo" rev-parse --verify --quiet "refs/tags/$ref" >/dev/null; then
  echo "deploy-wrapper.sh: refusing: no tag named $ref" >&2
  exit 2
fi

# A host list ("localhost,") does not load group_vars beside the inventory, so the shared vars
# come in as an extra-vars file, and ansible.cfg comes from the repo.
ANSIBLE_CONFIG="$playbook_dir/ansible.cfg"
export ANSIBLE_CONFIG
exec ansible-playbook -i 'localhost,' -c local -e "@$playbook_dir/group_vars/all.yml" -e "app_ref=$ref" -e "app_digest=$digest" "$playbook"
