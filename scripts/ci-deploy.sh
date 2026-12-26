#!/bin/sh
# CI deploy step: asks the host's deploy wrapper to deploy one commit.
# Usage: DEPLOY_HOST=<host address> ci-deploy.sh <commit-sha>
# The workflow loads the deploy key into ssh-agent and writes known_hosts before this runs, so
# ssh needs no key path here. The host's authorized_keys entry runs scripts/deploy-wrapper.sh with
# the SHA as its one argument, and that key can run nothing else.
# Refuses a bad SHA or host before ssh runs. Never prints the host. Exits with ssh's status.
set -eu

refuse() {
  echo "ci-deploy.sh: refusing: $1" >&2
  exit 2
}

[ "$#" -eq 1 ] || {
  echo "usage: ci-deploy.sh <commit-sha>" >&2
  exit 2
}
sha=$1

# A commit SHA: exactly 40 lowercase hex digits. A tag or branch is refused: the workflow passes the SHA it resolved.
case $sha in
  *[!0-9a-f]*) refuse "the ref must be a lowercase 40-hex commit SHA" ;;
esac
[ "${#sha}" -eq 40 ] || refuse "the ref must be a lowercase 40-hex commit SHA"

host=${DEPLOY_HOST-}
case $host in
  '') refuse "DEPLOY_HOST is not set" ;;
  -*) refuse "DEPLOY_HOST is not a host address" ;;
  *[[:space:]]*|*@*) refuse "DEPLOY_HOST is not a host address" ;;
esac

# -T: no pty. The target is deploy@<host>. A leading dash or an @ in the host is refused above, so the host cannot
# change the option or the login user.
exec ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=30 "deploy@$host" "$sha"
