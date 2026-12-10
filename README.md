# citations-needed

## Local setup

Needs Node 24 and Docker (for the local Postgres).

1. `cp .env.example .env` and replace the placeholders. `POSTGRES_PASSWORD` is the database password, and `DATABASE_URL` must use the same password and point at the database in step 2. `POSTGRES_PASSWORD` may use only letters, digits and - . _ ~, because it goes into `DATABASE_URL` unescaped. Compose itself does not check this. Each `AUTH_PASSWORD_*` must be a password you choose. `.env` is git-ignored; never commit it. Which variables each container gets: `db` gets `POSTGRES_PASSWORD`; `migrate` and `app` get every key in `.env` plus `DATABASE_URL`, built from `POSTGRES_PASSWORD` (they run only under Tilt). `compose.yaml` sets `PORT` to 3000 for `app`, which overrides a `PORT` in `.env`. Compare by hand after pulling a change to `.env.example`: re-check `.env` against `.env.example` and copy any new key across. `tilt up` checks the required keys only. `npm run stack:config` prints the stack's resolved config with secret values redacted, so you can see what each container gets without printing the secrets.
2. `docker compose -f compose.yaml -f compose.dev.yaml up -d db` starts Postgres 17 on localhost:5432 (local development only). The Tilt stack reads `compose.yaml` alone, so it has no host port for the database.
3. `npm run setup` installs the web and server dependencies (once).
4. `npm --prefix server run migrate` creates the tables in `DATABASE_URL` (safe to run again).
5. `npm run dev` starts the server on http://localhost:3000 and the front end on http://localhost:5173. Every request asks for one of the two users' basic-auth credentials. Port 3000 is also the Tilt app port, so stop one before starting the other.

## Running with Tilt

Needs Docker and [Tilt](https://docs.tilt.dev/install.html). `tilt up` runs the stack in `compose.yaml`: the database, a `migrate` service that applies the migrations once, then the app on http://127.0.0.1:3000 once the migrations have finished.

1. `cp .env.example .env` and set `POSTGRES_PASSWORD` and the `AUTH_*` values. `POSTGRES_PASSWORD` may use only letters, digits and - . _ ~, because it goes into `DATABASE_URL` unescaped. `tilt up` refuses any other value, but Compose itself does not check this. The containers take `DATABASE_URL` from the compose file, so the one in `.env` is not used by this stack. Which variables each container gets: `db` gets `POSTGRES_PASSWORD`; `migrate` and `app` get every key in `.env` plus `DATABASE_URL`, built from `POSTGRES_PASSWORD`. `compose.yaml` sets `PORT` to 3000 for `app`, which overrides a `PORT` in `.env`. `tilt up` names any required key that is missing or empty in `.env`, and then stops. Compare by hand after pulling a change to `.env.example`: re-check `.env` against `.env.example` and copy any new key across, because Tilt checks only the required keys.
2. `tilt up` builds the image and starts the stack. Tilt shows each service's status and prints the dashboard address.
3. `tilt down` stops the stack and keeps the database. The `pgdata` volume survives.
4. To start from an empty database, run `docker compose down -v`. It deletes the `pgdata` volume, so the next `tilt up` creates the tables again. Run the same reset after changing `POSTGRES_PASSWORD`: Postgres reads it only when it first creates the database, so editing `.env` alone does not change the password of an existing volume.

## Authentication

Basic auth with two users, from `AUTH_USER_ONE`/`AUTH_PASSWORD_ONE` and `AUTH_USER_TWO`/`AUTH_PASSWORD_TWO`, is the interim strategy. Proper accounts and social login (OAuth) are planned and will replace it. Until then, the front end and the API both require credentials: the dev server (`npm run dev`, read from `.env`) and the deployed image (read from its environment). Both refuse to start if any of the four variables is missing.

## Building the image

`docker build -t citations-needed .` builds the front end and the server into one image.

The image takes its configuration only from the environment: `DATABASE_URL`, `AUTH_USER_ONE`, `AUTH_PASSWORD_ONE`, `AUTH_USER_TWO`, `AUTH_PASSWORD_TWO` and optionally `PORT` (default 3000). Its command starts the server only. Migrations are a separate step: run `node dist/db/migrate.js` in the image before starting it, as the `migrate` service does in `compose.yaml`. Basic auth sends credentials on every request, so put it behind HTTPS on any real host; the app does not terminate TLS.

Run the migrations, then the server, against the local database, for example:
`docker run --rm --env-file .env -e DATABASE_URL=postgres://postgres:change-me@host.docker.internal:5432/citations_needed citations-needed node dist/db/migrate.js`
`docker run --rm -p 3000:3000 --env-file .env -e DATABASE_URL=postgres://postgres:change-me@host.docker.internal:5432/citations_needed citations-needed`

Replace `change-me` with the `POSTGRES_PASSWORD` in your `.env`. `host.docker.internal` resolves on Docker Desktop; on Linux Docker Engine add `--add-host=host.docker.internal:host-gateway` to each `docker run`.

## Deploying to Scaleway

The host needs Docker with the `docker compose` plugin, and this repo checked out.
The production stack is `compose.yaml` plus `compose.prod.yaml`.
Caddy serves HTTPS on ports 80 and 443. `app` stays on 127.0.0.1:3000, and Postgres runs on the same host with no published port.
Any other process on the host can reach 127.0.0.1:3000; that is accepted.

Put these in `.env` on the host. Copy `.env.example` to `.env` and replace every placeholder:

- `SITE_ADDRESS`: the public host name Caddy serves and gets a certificate for. Point its DNS at the host before the first start.
- `POSTGRES_PASSWORD`: the database password, letters, digits and - . _ ~ only, as in the local setup.
- `AUTH_USER_ONE`, `AUTH_PASSWORD_ONE`, `AUTH_USER_TWO`, `AUTH_PASSWORD_TWO`: the two basic-auth logins.
- `BACKUP_BUCKET`: the Object Storage bucket for nightly dumps. `BACKUP_REGION`: its region code, for example `fr-par`.
- `BACKUP_RETENTION_DAYS`: how many days of dumps under `backups/` to keep. Older dumps are deleted after each backup.
- `SCW_ACCESS_KEY`, `SCW_SECRET_KEY`: the Scaleway keys the backup uses to write to the bucket.

`migrate` and `app` receive every key in `.env`, so the Scaleway keys reach them too.
The app process can read them, so keep this host for this app only.
The backup service gets just the database URL, the bucket values and the Scaleway keys.

The first deploy, run on the host from the repo root:

    docker compose -f compose.yaml -f compose.prod.yaml up -d --build

Caddy requests the certificate on the first HTTPS request to `SITE_ADDRESS`. `docker compose -f compose.yaml -f compose.prod.yaml ps` shows each service's state.

To update, run `git pull`, then the same command.

To roll back, run `git checkout <previous-commit>`, then the same command.
Migrations only move forward. A rollback past a migration also needs the database restored from the dump taken before that migration.
`restore.sh` only checks a dump in a scratch database, so restoring the live database is a manual `pg_restore`.

A manual backup, which uploads a dump now and applies the retention rule:

    docker compose -f compose.yaml -f compose.prod.yaml run --rm backup /usr/local/bin/backup.sh

The restore check, which restores a dump into a scratch database, checks it, and drops that database. `<key>` is an object key printed by backup.sh, such as `backups/citations-needed-<UTC timestamp>.dump`:

    docker compose -f compose.yaml -f compose.prod.yaml run --rm backup /usr/local/bin/restore.sh <key>

The Scaleway product, region and price are recorded in the issue, not here.
