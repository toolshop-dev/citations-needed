# Deploy keys

This page is the inventory and runbook for the credentials the deploy path uses. It is part of #47, and the CI deploy path is #150. It names credentials only. No secret value, key body, IP address or account id is written here, and none may be added.

## Access model

Each host has a `deploy` user. It is a service account, used only by CI and by the operator's deploy command, and not an individual's login. Its `authorized_keys` entry is a forced command that can only run the deploy.

The `deploy` user's private key is one secret per environment in Scaleway Secret Manager, in region nl-ams. Only an IAM identity whose policy grants the read can release it. Removing that policy stops every future read.

CI reads the key with a CI IAM application, through a bootstrap credential kept in GitHub environment secrets. The key is held in memory for the run and is not written to the repository or to logs.

The operator's laptop reads the same secret through the deploy wrapper, with the operator's IAM user. The wrapper loads the key into an agent for the session and removes it when the session ends. No standing deploy key is kept on the laptop.

Scaleway IAM does not issue SSH certificates, so this design uses one service key per environment, stored and released through IAM. Key Manager is not used, because it holds encryption keys, not access credentials.

## Inventory

Each row names one credential. The owner is the repository owner for every row. The last rotation dates are not recorded in the repository; fill each Last rotated cell from the Scaleway console before the next rotation.

| Credential | Owner | Location | User | Last rotated |
| --- | --- | --- | --- | --- |
| deploy SSH key, per environment | Repository owner | Secret Manager in nl-ams, and authorized_keys on each host | deploy user, through CI and the deploy wrapper | not recorded |
| Scaleway API key, CI application | Repository owner | Scaleway IAM, with the bootstrap copy in GitHub environment secrets | CI workflow | not recorded |
| Scaleway API key, operator | Repository owner | Scaleway IAM user | Operator deploy wrapper | not recorded |
| registry credentials | Repository owner | Secret Manager in nl-ams | Image pulls on each host | not recorded |
| WorkOS keys: client ID, API key and cookie password | Repository owner | Host env file today; Secret Manager planned | app and migrate containers | not recorded |
| backup bucket key | Repository owner | Host env file, as SCW_ACCESS_KEY and SCW_SECRET_KEY | backup service | not recorded |

## Rotation

The deploy key is rotated every 90 days, and on demand whenever it may have been exposed. The steps run in this order:

1. Write a new secret version in Secret Manager for the environment's deploy key.
2. Update authorized_keys on each host through Ansible, so the new key is accepted alongside the old one.
3. Deploy with the new key, using the CI identity or the wrapper.
4. Disable the old version after one successful deploy cycle, so a failed rollout can still use it.
5. Check that the old key is refused by each host.

## Revoke

Removing the identity's policy stops the next secret read. Revoke the operator's policy when a laptop is lost or a person leaves. Revoke the CI application's policy when the bootstrap credential may be exposed. A revoke does not remove the key from authorized_keys, so follow it with a rotation.

## Break-glass

The break-glass role is a separate IAM role that reads the same deploy secret when the normal identities cannot. The role is not created yet. Until it exists, the procedure below describes what it must do.

The role is used only when the repository owner approves it. Each use is logged. The role is revoked after use, not left in place. Break-glass does not use a standing laptop key: the operator takes the key from the role for one session, and it is removed when the session ends.

## Remaining

This page covers the inventory and the runbook. The Done when items below are not covered by this change, and each stays open:

- Each host has a deploy user with no password login and a forced-command authorized_keys entry.
- CI and the operator each have an IAM identity with only the policies they need.
- A laptop deploy succeeds through the wrapper, and no standing deploy key is on the laptop.
- A CI deploy succeeds with the CI identity, and no secret value appears in workflow logs.
- Revoking the operator's policy stops secret reads, checked by trying one read.
- A rotation runs end to end on staging: new version written, authorized_keys updated, deploy succeeds, old version disabled, old key refused.
- The production environment requires approval and deploys only from the production tag.
- The last rotation dates in the inventory are filled from the Scaleway console.

Decision: the forced-command authorized_keys entry conflicts with the ansible-over-SSH step in #150. #150 has CI run ansible/deploy.yml over SSH, and Ansible needs a shell, while a forced command allows only the deploy. Both cannot hold for the same key. The forced-command entry is not built here. The user chooses one of the two before the deploy user work starts.
