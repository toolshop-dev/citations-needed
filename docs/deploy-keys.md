# Deploy keys

This page is the inventory and runbook for the credentials the deploy path uses. It is part of #47, and the CI deploy path is #150. It names credentials only. No secret value, key body, IP address or account id is written here, and none may be added.

## The rule

There is one way to get a deploy key, for every environment and every caller:

1. **Secret Manager is the only store.** The deploy key for an environment is the latest version of the secret `deploy-key` at path `/<environment>` (for example `/staging`, `/production`), in region nl-ams. GitHub does not hold a copy of any deploy key, and no laptop keeps a standing one.
2. **One fetch, everywhere.** A caller reads the latest version through the Secret Manager API, with its own IAM identity. The value is masked in logs, loaded into an ssh-agent for the step, and removed when the step ends. CI, the production workflow and the operator wrapper all use this fetch.
3. **One IAM application per caller per environment**, named `citations-needed-<caller>-<environment>`, with only the permission set it needs. Reading a deploy key needs `SecretManagerSecretAccess`. Every API key has a one-year expiry, and its renewal date is recorded when it is created.
4. **Bootstrap only in GitHub.** An environment's secrets hold the Scaleway API key that lets its CI identity call Secret Manager, the registry push key, the host address and the host's known-hosts line. None of these is a deploy key.
5. **Rotate by disabling, not deleting.** A new version is written, the host accepts both keys, the deploy is checked, and then the old version is disabled. The steps are under Rotation.

Exceptions, each with a named owner until it is moved into Secret Manager:

- The registry pull credential is a read-only key, not a deploy key. It is read from Secret Manager (secret id in `REGISTRY_PULL_SECRET_ID`) by `ansible/registry-pull.yml`, run from the operator's machine with the operator's identity, and written to `/home/deploy/.registry-pull-secret` as mode 0600. The host never holds the Secret Manager key. The playbook has not been run on any host yet.
- The backup bucket key stays in the host env file. It is not a deploy key.
- `PRODUCTION_DEPLOY_KEY` in GitHub is the one deploy key that breaks rule 1. It is removed when production uses the fetch (#185).

## Access model

Each host is to have a `deploy` user (planned). It is a service account, used only by CI and by the operator's deploy command, and not an individual's login. Its `authorized_keys` entry is to be a forced command that runs only scripts/deploy-wrapper.sh (planned; see Deploy path).

The `deploy` user's private key is planned as one secret per environment in Secret Manager, in region nl-ams (planned). Only an IAM identity whose policy grants the read can release it. Removing that policy stops every future read.

CI is planned to read the key with a CI IAM application (planned), through a bootstrap credential kept in GitHub environment secrets. The key is held in memory for the run and is not written to the repository or to logs.

The operator's laptop is planned to read the same secret, with the operator's IAM user, through the operator wrapper (planned; see Deploy path). The operator wrapper loads the key into an agent for the session and removes it when the session ends. No standing deploy key is kept on the laptop.

Scaleway IAM issues no SSH certificates, as far as the public docs we checked show (see the Findings section of issue #174). So the design uses one service key per environment, stored and released through IAM. Key Manager is not used: it holds encryption keys, not access credentials, as far as the public docs we checked show.

## Deploy path

The forced command on each host is the deploy wrapper, one script, scripts/deploy-wrapper.sh (planned: it is not installed on any host yet). The deploy user's authorized_keys entry names it as the command, so a key that reaches the host can run only this script (planned).

CI and the operator wrapper call the deploy wrapper over SSH, with two arguments: a 40-hex commit SHA or a tag, then the image digest (see below). Nobody runs Ansible over SSH as the deploy user. The host runs Ansible against itself, with a local connection (-i localhost, -c local). The shared group vars come in as an extra-vars file beside the playbook, and the ref is passed as app_ref. The deploy playbook's git task checks out that ref.

The script takes two arguments: the commit SHA (or tag), then the image digest, `sha256:` followed by 64 lowercase hex digits. The digest is what the host pulls, so a tag that is moved later cannot change what runs. Each argument is checked on its own, with no whitespace inside or around it. A 40-character lowercase hex string is a SHA. Any other hex string is read as a tag name, so an 18-character hex string is a tag name. A tag name is 1 to 100 letters, digits, dots, underscores and hyphens, starts with a letter or digit, and has no two dots in a row. An uppercase 40-character hex string is refused. Anything else is refused with exit 2 before anything runs. If ansible-playbook is not on PATH, the script exits 127 with one message. The playbook path defaults to /home/deploy/citations-needed/ansible/deploy.yml, and DEPLOY_PLAYBOOK overrides it.

## Inventory

Each row names one credential. The owner is the repository owner for every row. The owner, location and user cells are as the design states them, not yet checked in the Scaleway console. The last rotation dates are not recorded in the repository. Fill each Last rotated cell from the Scaleway console before the next rotation.

| Credential | Owner | Location | User | Last rotated |
| --- | --- | --- | --- | --- |
| deploy SSH key, per environment | Repository owner | Secret Manager in nl-ams, and authorized_keys on each host | deploy user, through CI and the operator wrapper | not recorded |
| Scaleway API key, CI application | Repository owner | Scaleway IAM, with the bootstrap copy in GitHub environment secrets | CI workflow | not recorded |
| Scaleway API key, operator | Repository owner | Scaleway IAM user | Operator wrapper | not recorded |
| registry credentials | Repository owner | Secret Manager in nl-ams | Image pulls on each host | not recorded |
| WorkOS keys: client ID, API key and cookie password | Repository owner | Host env file today; Secret Manager planned | app and migrate containers | not recorded |
| backup bucket key | Repository owner | Host env file, as SCW_ACCESS_KEY and SCW_SECRET_KEY | backup service | not recorded |

## Rotation

The deploy key is rotated every 90 days, and on demand whenever it may have been exposed. The steps run in this order:

1. Write a new secret version in Secret Manager for the environment's deploy key (planned).
2. Update authorized_keys on each host through Ansible, so the new key is accepted alongside the old one (planned). `ansible/deploy-key.yml` does this. It is written but has not been run on any host, so this step stays planned for live use.
3. Deploy with the new key, using the CI identity or the operator wrapper (planned).
4. Disable the old version after one successful deploy cycle, so a failed rollout can still use it (planned).
5. Remove the old key's entry from authorized_keys on each host, through Ansible (planned). The same `ansible/deploy-key.yml` removes it when `deploy_key_retired_public_key` is given. It has not been run on any host, so this step stays planned for live use.
6. Check that the old key is refused by each host (planned).

## Revoke

Removing the identity's policy stops the next secret read. Revoke the operator's policy when a laptop is lost or a person leaves. Revoke the CI application's policy when the bootstrap credential may be exposed. A revoke does not remove the key from authorized_keys, so follow it with a rotation.

## Break-glass

The break-glass role is a separate IAM role that reads the same deploy secret when the normal identities cannot. The role is not created yet. Until it exists, the procedure below describes what it must do.

The role is used only when the repository owner approves it. Each use is logged. The role is revoked after use, not left in place. Break-glass does not use a standing laptop key: the operator takes the key from the role for one session, and it is removed when the session ends.

1. Request the role, and get the repository owner's approval in writing before any use.
2. Assume the role, and log the reason for the use with the request.
3. Read the deploy key for the one session that needs it, then revoke the role and confirm the revoke in the log.

## Remaining

This page covers the inventory and the runbook. The Done when items below are not covered by this change, and each stays open:

- Each host has a deploy user with no password login and a forced-command authorized_keys entry.
- CI and the operator each have an IAM identity with only the policies they need.
- A laptop deploy succeeds through the operator wrapper, and no standing deploy key is on the laptop.
- A CI deploy succeeds with the CI identity, and no secret value appears in workflow logs.
- Revoking the operator's policy stops secret reads, checked by trying one read.
- A rotation runs end to end on staging: new version written, authorized_keys updated, deploy succeeds, old version disabled, old key refused.
- The production environment requires approval and deploys only from the production tag.
- The Last rotated cells in the inventory are filled from the Scaleway console.
- The step to create the break-glass role itself, with its policy and its logging.
- Each host has the ansible package. The wrapper in the checkout runs ansible-playbook on the host, and site.yml does not install ansible, so the wrapper exits 127 on a fresh host.
