#!/bin/sh
# CI deploy step: asks the host's deploy wrapper to deploy one commit.
# Usage: DEPLOY_HOST=<host address> ci-deploy.sh <commit-sha> <image-digest>
# The workflow loads the deploy key into ssh-agent and writes known_hosts before this runs, so
# ssh needs no key path here. The host's authorized_keys entry runs scripts/deploy-wrapper.sh with
# the SHA and the image digest as its two arguments, and that key can run nothing else.
# Refuses a bad SHA or host before ssh runs. Never prints the host. Exits with ssh's status.
set -eu

refuse() {
  echo "ci-deploy.sh: refusing: $1" >&2
  exit 2
}

[ "$#" -eq 2 ] || {
  echo "usage: ci-deploy.sh <commit-sha> <image-digest>" >&2
  exit 2
}
sha=$1
digest=$2

# A commit SHA: exactly 40 lowercase hex digits. A tag or branch is refused: the workflow passes the SHA it resolved.
case $sha in
  *[!0-9a-f]*) refuse "the ref must be a lowercase 40-hex commit SHA" ;;
esac
[ "${#sha}" -eq 40 ] || refuse "the ref must be a lowercase 40-hex commit SHA"

# The image digest the build pushed, as sha256:<64 lowercase hex>. The host pulls by this digest, so a tag that is
# later moved cannot change what runs.
case $digest in
  sha256:*) ;;
  *) refuse "the digest must be sha256:<64 lowercase hex>" ;;
esac
hex=${digest#sha256:}
case $hex in
  *[!0-9a-f]*) refuse "the digest must be sha256:<64 lowercase hex>" ;;
esac
[ "${#hex}" -eq 64 ] || refuse "the digest must be sha256:<64 lowercase hex>"

host=${DEPLOY_HOST-}
case $host in
  '') refuse "DEPLOY_HOST is not set" ;;
  -*) refuse "DEPLOY_HOST is not a host address" ;;
  *[[:space:]]*|*@*) refuse "DEPLOY_HOST is not a host address" ;;
esac

# -T: no pty. The target is deploy@<host>. A leading dash or an @ in the host is refused above, so the host cannot
# change the option or the login user.
exec ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=30 "deploy@$host" "$sha $digest"
