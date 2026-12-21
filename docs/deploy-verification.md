# Deploy verification

These checks confirm that a host deployed from this repo matches the staging steps in #47: DNS, the certificate, the sign-in gate, the open ports, the `.env` file, the compose config, the backups. Run them after each deploy, and before you call a host done.

## What it checks and why

Most checks run from your machine with `scripts/deploy-verify.mjs`. They reach the host over `ssh` as the deploy user, and the site over HTTPS, DNS and `nmap` from outside. The script prints one line per check. It never prints a secret: `.env` is read as key names only, and the compose config is parsed in memory and dropped.

The script changes nothing on the host. The one exception is `--backup`, which uploads one dump to the bucket and restore-checks it in a scratch database. Leave it off unless you mean to write a dump.

Some checks cannot be scripted from outside the host, such as a browser sign-in or the IPv6 scan. Those are listed under Manual steps, each with its expected result.

## Prerequisites

On the operator machine:

- Node 20.11 or later. The scripts use `import.meta.dirname`.
- `ssh` access to the host as the deploy user, with a key that needs no passphrase prompt (`BatchMode=yes` is set, so ssh never asks).
- `nmap` on your `PATH`. Install with `brew install nmap` on macOS or `apt install nmap` on Ubuntu. The port scan fails with "nmap is not on PATH" without it.
- `dig` is optional. It is the manual equivalent of the DNS check.

On the host: Docker with the `docker compose` plugin, the checkout at `/home/deploy/citations-needed`, and `python3` (Ubuntu ships it). The env file lives at `/home/deploy/citations-needed.env`, as `app_env_file` in `ansible/group_vars/all.yml` sets it.

## How to run

    node scripts/deploy-verify.mjs --ssh deploy@<address> --site <site> --address <address>

Use the host's public IPv4 for `<address>`, and the `SITE_ADDRESS` from `.env` for `<site>`. Add `--backup` only when you mean to write one dump to the bucket:

    node scripts/deploy-verify.mjs --ssh deploy@<address> --site <site> --address <address> --backup

Other options, with their defaults: `--app-dir /home/deploy/citations-needed`, `--env-file /home/deploy/citations-needed.env`, `--deploy-user deploy`. The exit status is 0 when every check passes, 1 when any fails, and 2 for a usage error. `backup-and-restore` prints SKIP without `--backup`, which does not change the exit status.

The port scan takes minutes, because it scans all 65535 TCP ports.

In a terminal, the script prints a progress line on stderr as each check starts and how long it took. Each PASS, FAIL or SKIP line prints on stdout as soon as its check finishes, so you see results while later checks run. When stderr is not a terminal (a pipe or a redirect), no progress lines are written, and the output is the same as before.

## Automated checks

Each row is one check, named as the script prints it. The command is what the check runs, or the manual equivalent. Expected results are what a pass looks like.

| Check | How to run | Expected result | Scripted |
| --- | --- | --- | --- |
| `dns-points-at-host` | `dig +short A <site>` | The `<address>` IPv4 is in the answer. | yes |
| `https-certificate` | `openssl s_client -connect <site>:443 -servername <site> -verify_hostname <site> -verify_return_error </dev/null` | Verify return code 0, the certificate names `<site>`, and its notAfter date is in the future. | yes |
| `unauthenticated-refused` | `curl -s -o /dev/null -w '%{http_code}' https://<site>/api/session` | Prints `401`. The request has no cookie. | yes |
| `port-scan` | `nmap -Pn -sT -p 1-65535 --open -oG - <address>` | The open TCP ports are exactly 22, 80 and 443. Takes minutes. | yes |
| `env-file` | `ssh deploy@<address> 'ls -l /home/deploy/citations-needed.env'` | Owner `deploy`, mode `-rw-------` (600), a regular file. | yes |
| `env-keys` | `ssh deploy@<address> "awk '{ sub(/^[ \t]*/, \"\"); sub(/^export[ \t]+/, \"\"); if (match(\$0, /^[A-Za-z_][A-Za-z0-9_]*/) && substr(\$0, RLENGTH + 1) ~ /^[ \t]*=/) print substr(\$0, 1, RLENGTH) }' '/home/deploy/citations-needed.env'"` | Every name printed for `/home/deploy/citations-needed/.env.example` (run the same command on that file) is in the env file list. Names only. | yes |
| `no-exported-secrets` | `ssh deploy@<address> "bash -lc 'compgen -e'"` | No name from the env file list appears in the output. Names only. | yes |
| `compose-resolves-env` | `ssh deploy@<address> "cd /home/deploy/citations-needed && docker compose -f compose.yaml -f compose.prod.yaml config --format json"` | `app` and `migrate` have every env file key, `db` has `POSTGRES_PASSWORD`, and `backup` has `BACKUP_BUCKET`, `BACKUP_REGION`, `BACKUP_RETENTION_DAYS`, `SCW_ACCESS_KEY`, `SCW_SECRET_KEY` and `DATABASE_URL`. The output holds values: do not paste it anywhere. | yes |
| `backup-and-restore` | `ssh deploy@<address> "cd /home/deploy/citations-needed && docker compose -f compose.yaml -f compose.prod.yaml run --rm backup /usr/local/bin/backup.sh"`, then the same with `/usr/local/bin/restore.sh <key>` | Only with `--backup`; without it the script prints SKIP. backup.sh prints `backup.sh: uploaded backups/citations-needed-<UTC stamp>.dump`, and restore.sh prints `restore check passed`. | yes |
| `nightly-backup` | `ssh deploy@<address> "cd /home/deploy/citations-needed && docker compose -f compose.yaml -f compose.prod.yaml logs --no-color --since 30h backup"` | The last `nightly.sh: <UTC stamp> backup ok` line is no more than 30 hours old and no more than 5 minutes in the future. A failed or missing run is a FAIL. | yes |

The `env-file` and `env-keys` checks cover `.env` as the file at `app_env_file`. The checkout's `.env` is a link to that file, so checking the file checks what the containers read.

The script runs `env-file` with `python3`, not GNU `stat`, so it works the same on a host and on a Mac. It uses `lstat`, so a symlink at the env file path reports kind `link` and FAILS, even when the file it points to is mode 600.

`env-keys` and `no-exported-secrets` read names only. Both accept a name at the start of a line, with optional leading spaces, an optional `export ` prefix, and any letters, digits or underscores (lower case too), before optional spaces and `=`.

`backup-and-restore` passes only when `restore.sh` exits 0, prints `restore check passed`, and prints no line that says `restore check failed` (in any case).

## Manual steps

These cannot be scripted from outside the host or need a person in a browser or dashboard. Run each, and write the result into #47.

1. Open `https://<site>/login` in a browser. Expected: the sign-in page loads with no certificate warning.
2. In the WorkOS dashboard, check that `https://<site>/login` is registered as a sign-out redirect for the application. Expected: the URL is in the list, and signing out in the app ends on the sign-in page.
3. Scan the host's IPv6 address (from the provider panel, or `ip -6 addr` on the host): `nmap -6 -Pn -sT -p 1-65535 --open <ipv6>`. Expected: the open ports are exactly 22, 80 and 443. ufw allows the same three ports over IPv6 by default (see the README firewall notes).
4. The morning after a 03:00 UTC run, rerun the script without `--backup`. Expected: `nightly-backup` prints PASS, and its stamp is a time after 03:00 UTC that day.
5. Record the results in #47: paste the script's PASS, FAIL and SKIP lines (they hold no secrets) and today's date in UTC into the staging step list. Expected: #47 has one line per automated check, the manual results, and a date. Any FAIL stays open in #47 with its reason.

## What replaces the basic-auth check in #47

#47 once asked for a basic-auth check on the site. The app has no basic auth. `Caddyfile` has no `basic_auth`, and the sign-in gate is WorkOS. The session gate in `server/src/app.ts` answers an unauthenticated `/api/` request with 401. So `unauthenticated-refused` checks `GET /api/session` with no cookie, and expects 401. Any other status is a FAIL.
