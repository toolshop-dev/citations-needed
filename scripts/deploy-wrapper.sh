#!/bin/sh
# Deploy wrapper: the forced command for the deploy user on each host.
# Takes one commit SHA or tag, validates it, and runs the deploy playbook against this host
# (local connection). The deploy playbook's git task checks out that ref.
# Usage: deploy-wrapper.sh <commit-sha|tag>, or SSH_ORIGINAL_COMMAND set to the same single token.
LC_ALL=C
export LC_ALL
set -eu

usage() {
  echo "usage: deploy-wrapper.sh <commit-sha|tag>" >&2
  exit 2
}

refuse() {
  echo "deploy-wrapper.sh: refusing: ref must be a 40-hex commit SHA or a tag name" >&2
  exit 2
}

# A commit SHA: exactly 40 lowercase hex digits.
is_sha() {
  case $1 in
    *[!0-9a-f]*) return 1 ;;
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
  [ "$#" -eq 1 ] || usage
  input=$1
fi

# Split the input into words with globbing off, so the count is the number of tokens.
set -f
# shellcheck disable=SC2086
set -- $input
set +f
[ "$#" -eq 1 ] || usage
ref=$1
case $ref in
  -*) usage ;;
esac

if ! is_sha "$ref" && ! is_tag "$ref"; then
  refuse
fi

playbook=${DEPLOY_PLAYBOOK:-/home/deploy/citations-needed/ansible/deploy.yml}
playbook_dir=$(dirname "$playbook")
# A host list ("localhost,") does not load group_vars beside the inventory, so the shared vars
# come in as an extra-vars file, and ansible.cfg comes from the repo.
ANSIBLE_CONFIG="$playbook_dir/ansible.cfg"
export ANSIBLE_CONFIG
exec ansible-playbook -i 'localhost,' -c local -e "@$playbook_dir/group_vars/all.yml" -e "app_ref=$ref" "$playbook"
