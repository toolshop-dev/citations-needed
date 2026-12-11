# citations-needed

## Local setup

Needs Node 24 and Docker (for the local Postgres).

1. `cp .env.example .env` and replace the placeholders. `POSTGRES_PASSWORD` is the database password, and `DATABASE_URL` must use the same password and point at the database in step 2. `POSTGRES_PASSWORD` may use only letters, digits and - . _ ~, because it goes into `DATABASE_URL` unescaped. Compose itself does not check this. The `WORKOS_*` keys come from your WorkOS application (see Authentication). `.env` is git-ignored; never commit it. Which variables each container gets: `db` gets `POSTGRES_PASSWORD`; `migrate` and `app` get every key in `.env` plus `DATABASE_URL`, built from `POSTGRES_PASSWORD` (they run only under Tilt). `compose.yaml` sets `PORT` to 3000 for `app`, which overrides a `PORT` in `.env`. Compare by hand after pulling a change to `.env.example`: re-check `.env` against `.env.example` and copy any new key across. `tilt up` checks the required keys only. `npm run stack:config` prints the stack's resolved config with secret values redacted, so you can see what each container gets without printing the secrets. Worker worktrees get their `.env` from inky; see [Worker worktrees and .env](#worker-worktrees-and-env).
2. `docker compose -f compose.yaml -f compose.dev.yaml up -d db` starts Postgres 17 on localhost:5432 (local development only). The Tilt stack reads `compose.yaml` alone, so it has no host port for the database.
3. `npm run setup` installs the web and server dependencies (once).
4. `npm --prefix server run migrate` creates the tables in `DATABASE_URL` (safe to run again).
5. `npm run dev` starts the server on http://localhost:3000 and the front end on http://localhost:5173. Open http://localhost:5173: without a session you are sent to the WorkOS sign-in page. Port 3000 is also the Tilt app port, so stop one before starting the other.

## Running with Tilt

Needs Docker and [Tilt](https://docs.tilt.dev/install.html). `tilt up` runs the stack in `compose.yaml`: the database, a `migrate` service that applies the migrations once, then the app once the migrations have finished. The app publishes a random 127.0.0.1 port. The `portless` resource routes it to the app's name, and the `storybook` resource runs Storybook and routes it to the Storybook name. Run `PORTLESS_PORT=1355 portless proxy start --no-tls` once beforehand (no sudo); see `scripts/portless-alias.sh`. Every name uses Portless port 1355 and nothing else:

| Checkout | App | Storybook |
| --- | --- | --- |
| Main (`citations-needed`) | http://app.citations-needed.localhost:1355 | http://storybook.citations-needed.localhost:1355 |
| Worker `wP` (worktree) | http://wP.app.citations-needed.localhost:1355 | http://wP.storybook.citations-needed.localhost:1355 |

A worktree takes its name from its worker ID (`HERDR_WORKSPACE_ID`). Storybook starts on the first free port from 6006 up and runs with `--exact-port`, so `scripts/storybook.sh` points the Storybook name at the port it actually uses. The Tilt UI links to the names it bound. If the app's random port changes without a Tilt restart, trigger the `portless` resource again.

Each worker's sign-in callback is a manual WorkOS step, and nothing here registers it. Tilt sets a worktree's `WORKOS_REDIRECT_URI` to its own callback, for example `http://wP.app.citations-needed.localhost:1355/callback`. The worker goes first in the name so that one WorkOS wildcard covers every worker: register `http://*.app.citations-needed.localhost:1355/callback` under Redirects once, by hand, and it covers each worker's callback. WorkOS does not accept a wildcard that is not the furthest subdomain, which is why the worker is not last. The main checkout's callback `http://app.citations-needed.localhost:1355/callback` is outside that wildcard, so register it separately. Until a worker's callback is covered, WorkOS rejects the sign-in from that worktree.

1. `cp .env.example .env` and set `POSTGRES_PASSWORD` and the `WORKOS_*` values. For the main checkout, set `WORKOS_REDIRECT_URI` to `http://app.citations-needed.localhost:1355/callback` and register that URI in WorkOS by hand, as described above. `POSTGRES_PASSWORD` may use only letters, digits and - . _ ~, because it goes into `DATABASE_URL` unescaped. `tilt up` refuses any other value, but Compose itself does not check this. The containers take `DATABASE_URL` from the compose file, so the one in `.env` is not used by this stack. Which variables each container gets: `db` gets `POSTGRES_PASSWORD`; `migrate` and `app` get every key in `.env` plus `DATABASE_URL`, built from `POSTGRES_PASSWORD`. `compose.yaml` sets `PORT` to 3000 for `app`, which overrides a `PORT` in `.env`. `tilt up` names any required key that is missing or empty in `.env`, and then stops. Compare by hand after pulling a change to `.env.example`: re-check `.env` against `.env.example` and copy any new key across, because Tilt checks only the required keys.
2. `tilt up` builds the image and starts the stack. Tilt shows each service's status and prints the dashboard address.
3. `tilt down` stops the stack and keeps the database. The `pgdata` volume survives.
4. To start from an empty database, run `docker compose down -v`. It deletes the `pgdata` volume, so the next `tilt up` creates the tables again. Run the same reset after changing `POSTGRES_PASSWORD`: Postgres reads it only when it first creates the database, so editing `.env` alone does not change the password of an existing volume.

## Worker worktrees and .env

inky copies the repo-root `.env` into each new worker worktree when it spawns a worker. The stream profile's env list includes `.`, so the copy comes from the main checkout first. A worker does not copy `.env` by hand.

- `.env` is git-ignored and never committed. The main checkout's `.env` is the source for every copy.
- inky does not check the keys when it copies. A stale main `.env` is copied as it is, so run `npm run env:check` in a new worker worktree to see which keys are missing.
- When `.env.example` gains a key, copy the key into the main checkout's `.env` yourself, keeping the value you set, then run `npm run env:check` in the main checkout.
- inky never overwrites a worktree's existing `.env`. An existing worker worktree needs the new key copied by hand too, then `npm run env:check` in that worktree.
- No key is marked as shared (inky's `--shared`). inky does not copy from a worktree whose `.env` sets a shared key. Marking the API keys shared would leave a worker with no copy source once the main `.env` holds them.

## Authentication

Sign-in uses WorkOS AuthKit, with email and password only. Sign-up is off: public sign-up is turned off in the WorkOS environment, by turning off the "Sign up" setting in the WorkOS dashboard's authentication section. The app has no sign-up page or route, and the owner creates every account by hand.

Keys in `.env` (see `.env.example`):

- `WORKOS_CLIENT_ID` and `WORKOS_API_KEY`: from the WorkOS dashboard. Keep the API key secret.
- `WORKOS_REDIRECT_URI`: the callback the browser returns to. Register it in WorkOS under Redirects. Use `http://localhost:5173/callback` for `npm run dev`, and `http://app.citations-needed.localhost:1355/callback` for Tilt in the main checkout. Each worker's Tilt callback matches the WorkOS wildcard `http://*.app.citations-needed.localhost:1355/callback` (for example `http://wP.app.citations-needed.localhost:1355/callback` for worker `wP`). Register the wildcard once and the main callback separately, plus any other callback you use, and the deployed host's when there is one.
- `WORKOS_COOKIE_PASSWORD`: seals the session cookie; at least 32 characters, for example from `openssl rand -base64 32`.

Register the sign-out redirect in WorkOS as `/login` on the same origin as the redirect URI (for example `http://localhost:5173/login`), so that signing out returns to the sign-in page.

### Creating an account by hand

Sign-up is off, so the owner creates each account in the WorkOS dashboard: open Users, create the user with the account's email address and a password. The first sign-in creates that user's owner row, which starts empty. Nothing is added to the database by hand.

Migration 0011 needs every existing owner row to have a WorkOS user ID. It refuses to run otherwise, so sign in as each existing owner before that migration.

The session cookie is HttpOnly and SameSite=Lax, and Secure when `WORKOS_REDIRECT_URI` is https. Sign-out is a POST, so a link cannot end a session.

## Reading the logs

The server writes one line per event. In production (`NODE_ENV=production`, which the Dockerfile sets) each line is a JSON object with `level`, `time`, `msg` and `requestId`. Any other environment writes readable text with the same fields.

Every response carries an `X-Request-Id` header. An error response's JSON carries the same value as `requestId`. To find a request's logs, take that ID and search the server's log for it, for example `docker compose logs app | grep <request-id>`. Every line written while the request ran carries the ID. A caller may send its own `X-Request-Id` of up to 64 letters, digits, `_` or `-`; any other value is replaced.

The levels:

- `debug`: development only. A trace line as each request starts. Not written in production.
- `info`: each request completed, the server starting, each model call that was made (not each cache hit), and each successful OpenAlex search.
- `warn`: a sign-out where WorkOS gave no end-session URL. The local session still ends, and the user goes to `/login`.
- `error`: a request, stage or database connection that failed. For an OpenAlex or model failure the line names the service (`openalex` or `model`) with its status and message. For a WorkOS failure it names `workos` with its status and code, never the message.

Secrets (API keys, the cookie password and session cookies) are removed from every line, and the sign-in code is never logged. The provider's and OpenAlex's bodies are cut to 300 characters.

## Building the image

`docker build -t citations-needed .` builds the front end and the server into one image.

The image takes its configuration only from the environment: `DATABASE_URL`, `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `WORKOS_REDIRECT_URI`, `WORKOS_COOKIE_PASSWORD` and optionally `PORT` (default 3000). Its command starts the server only. Migrations are a separate step: run `node dist/db/migrate.js` in the image before starting it, as the `migrate` service does in `compose.yaml`. The session cookie is set over HTTPS in a real deployment, so put the app behind HTTPS on any real host; the app does not terminate TLS.

Run the migrations, then the server, against the local database, for example:
`docker run --rm --env-file .env -e DATABASE_URL=postgres://postgres:change-me@host.docker.internal:5432/citations_needed citations-needed node dist/db/migrate.js`
`docker run --rm -p 3000:3000 --env-file .env -e DATABASE_URL=postgres://postgres:change-me@host.docker.internal:5432/citations_needed citations-needed`

Replace `change-me` with the `POSTGRES_PASSWORD` in your `.env`. `host.docker.internal` resolves on Docker Desktop; on Linux Docker Engine add `--add-host=host.docker.internal:host-gateway` to each `docker run`.

## Deploying to Scaleway

The host needs Docker with the `docker compose` plugin, and this repo checked out.
The production stack is `compose.yaml` plus `compose.prod.yaml`.
Caddy serves HTTPS on ports 80 and 443. `app` publishes only on 127.0.0.1, on a random host port, so it is not reachable from outside the host. Postgres runs on the same host with no published port.
Any other process on the host can reach that loopback port; that is accepted.

Put these in `.env` on the host. Copy `.env.example` to `.env` and replace every placeholder:

- `SITE_ADDRESS`: the public host name Caddy serves and gets a certificate for. Point its DNS at the host before the first start.
- `POSTGRES_PASSWORD`: the database password, letters, digits and - . _ ~ only, as in the local setup.
- `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `WORKOS_COOKIE_PASSWORD`: the WorkOS AuthKit sign-in values, as in the local setup.
- `WORKOS_REDIRECT_URI`: the public callback for this host, `https://<SITE_ADDRESS>/callback`. It must be registered in WorkOS.
- `BACKUP_BUCKET`: the Object Storage bucket for nightly dumps. `BACKUP_REGION`: its region code, for example `fr-par`.
- `BACKUP_RETENTION_DAYS`: how many days of dumps under `backups/` to keep. Older dumps are deleted after each backup.
- `SCW_ACCESS_KEY`, `SCW_SECRET_KEY`: the Scaleway keys the backup uses to write to the bucket.

`migrate` and `app` receive every key in `.env`, so the Scaleway keys reach them too.
The app process can read them, so keep this host for this app only.
The backup service gets just the database URL, the bucket values and the Scaleway keys.

The first deploy, run on the host from the repo root:

    docker compose -f compose.yaml -f compose.prod.yaml up -d --build

Caddy requests the certificate on the first HTTPS request to `SITE_ADDRESS`. `docker compose -f compose.yaml -f compose.prod.yaml ps` shows each service's state.

To update, run `git pull`, then the same command. A database with owner rows must have each owner's WorkOS user ID set (see the migration note under Authentication) before updating; the first deploy is unaffected.

To roll back, run `git checkout <previous-commit>`, then the same command.
Migrations only move forward. A rollback past a migration also needs the database restored from the dump taken before that migration.
`restore.sh` only checks a dump in a scratch database, so restoring the live database is a manual `pg_restore`.

A manual backup, which uploads a dump now and applies the retention rule:

    docker compose -f compose.yaml -f compose.prod.yaml run --rm backup /usr/local/bin/backup.sh

The restore check, which restores a dump into a scratch database, checks it, and drops that database. `<key>` is an object key printed by backup.sh, such as `backups/citations-needed-<UTC timestamp>.dump`:

    docker compose -f compose.yaml -f compose.prod.yaml run --rm backup /usr/local/bin/restore.sh <key>

The Scaleway product, region and price are recorded in the issue, not here.
