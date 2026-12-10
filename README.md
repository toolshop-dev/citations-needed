# citations-needed

## Local setup

Needs Node 24 and Docker (for the local Postgres).

1. `cp .env.example .env` and replace the placeholders. `POSTGRES_PASSWORD` is the database password, and `DATABASE_URL` must use the same password and point at the database in step 2. `POSTGRES_PASSWORD` may use only letters, digits and - . _ ~, because it goes into `DATABASE_URL` unescaped. Compose itself does not check this. The `WORKOS_*` keys come from your WorkOS application (see Authentication). `.env` is git-ignored; never commit it. Which variables each container gets: `db` gets `POSTGRES_PASSWORD`; `migrate` and `app` get every key in `.env` plus `DATABASE_URL`, built from `POSTGRES_PASSWORD` (they run only under Tilt). `compose.yaml` sets `PORT` to 3000 for `app`, which overrides a `PORT` in `.env`. Compare by hand after pulling a change to `.env.example`: re-check `.env` against `.env.example` and copy any new key across. `tilt up` checks the required keys only. `npm run stack:config` prints the stack's resolved config with secret values redacted, so you can see what each container gets without printing the secrets.
2. `docker compose -f compose.yaml -f compose.dev.yaml up -d db` starts Postgres 17 on localhost:5432 (local development only). The Tilt stack reads `compose.yaml` alone, so it has no host port for the database.
3. `npm run setup` installs the web and server dependencies (once).
4. `npm --prefix server run migrate` creates the tables in `DATABASE_URL` (safe to run again).
5. `npm run dev` starts the server on http://localhost:3000 and the front end on http://localhost:5173. Open http://localhost:5173: without a session you are sent to the WorkOS sign-in page. Port 3000 is also the Tilt app port, so stop one before starting the other.

## Running with Tilt

Needs Docker and [Tilt](https://docs.tilt.dev/install.html). `tilt up` runs the stack in `compose.yaml`: the database, a `migrate` service that applies the migrations once, then the app once the migrations have finished. The app publishes a random 127.0.0.1 port, and the `portless` resource routes it to http://citations-needed.localhost:1355. Run `PORTLESS_PORT=1355 portless proxy start --no-tls` once beforehand (no sudo); see `scripts/portless-alias.sh`. The main checkout binds http://citations-needed.localhost:1355. A worktree binds its worker ID (`HERDR_WORKSPACE_ID`), for example http://wP.citations-needed.localhost:1355, and Tilt sets that worktree's `WORKOS_REDIRECT_URI` to its own callback, so the worker registers `http://<worker>.citations-needed.localhost:1355/callback` in WorkOS. The Tilt UI links to the name it bound. If the app's random port changes without a Tilt restart, trigger the `portless` resource again.

1. `cp .env.example .env` and set `POSTGRES_PASSWORD` and the `WORKOS_*` values. `POSTGRES_PASSWORD` may use only letters, digits and - . _ ~, because it goes into `DATABASE_URL` unescaped. `tilt up` refuses any other value, but Compose itself does not check this. The containers take `DATABASE_URL` from the compose file, so the one in `.env` is not used by this stack. Which variables each container gets: `db` gets `POSTGRES_PASSWORD`; `migrate` and `app` get every key in `.env` plus `DATABASE_URL`, built from `POSTGRES_PASSWORD`. `compose.yaml` sets `PORT` to 3000 for `app`, which overrides a `PORT` in `.env`. `tilt up` names any required key that is missing or empty in `.env`, and then stops. Compare by hand after pulling a change to `.env.example`: re-check `.env` against `.env.example` and copy any new key across, because Tilt checks only the required keys.
2. `tilt up` builds the image and starts the stack. Tilt shows each service's status and prints the dashboard address.
3. `tilt down` stops the stack and keeps the database. The `pgdata` volume survives.
4. To start from an empty database, run `docker compose down -v`. It deletes the `pgdata` volume, so the next `tilt up` creates the tables again. Run the same reset after changing `POSTGRES_PASSWORD`: Postgres reads it only when it first creates the database, so editing `.env` alone does not change the password of an existing volume.

## Authentication

Sign-in uses WorkOS AuthKit, with email and password only. Sign-up is off: public sign-up is turned off in the WorkOS environment, by turning off the "Sign up" setting in the WorkOS dashboard's authentication section. The app has no sign-up page or route, and the owner creates every account by hand.

Keys in `.env` (see `.env.example`):

- `WORKOS_CLIENT_ID` and `WORKOS_API_KEY`: from the WorkOS dashboard. Keep the API key secret.
- `WORKOS_REDIRECT_URI`: the callback the browser returns to. Register it in WorkOS under Redirects. Use `http://localhost:5173/callback` for `npm run dev`, and `http://citations-needed.localhost:1355/callback` for Tilt (and `http://<worker>.citations-needed.localhost:1355/callback` per worker). Register each one you use, and the deployed host's when there is one.
- `WORKOS_COOKIE_PASSWORD`: seals the session cookie; at least 32 characters, for example from `openssl rand -base64 32`.

Register the sign-out redirect in WorkOS as `/login` on the same origin as the redirect URI (for example `http://localhost:5173/login`), so that signing out returns to the sign-in page.

### Creating an account by hand

Each owner has a key, listed in `server/seed/owners.json` (for example `"owners": ["gary"]`). The migrate step creates one owner row per key, in every environment, so nothing is edited in the database.

1. Add the key to `server/seed/owners.json` (lower-case letters, digits and hyphens, starting with a letter or digit), then run `npm --prefix server run migrate`.
2. In the WorkOS dashboard, open Users, create the user with the account's email address and a password, and set its external ID to the same key.
3. Sign in at the app. The first sign-in saves the WorkOS user ID on the owner row. A WorkOS user with no key, or an unknown key, is refused with 403.

Existing owners keep their data: migration 0010 copies each old username into its key. Set each existing owner's WorkOS external ID to that old username.

The session cookie is HttpOnly and SameSite=Lax, and Secure when `WORKOS_REDIRECT_URI` is https. Sign-out is a POST, so a link cannot end a session.

## Building the image

`docker build -t citations-needed .` builds the front end and the server into one image.

The image takes its configuration only from the environment: `DATABASE_URL`, `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `WORKOS_REDIRECT_URI`, `WORKOS_COOKIE_PASSWORD` and optionally `PORT` (default 3000). Its command starts the server only. Migrations are a separate step: run `node dist/db/migrate.js` in the image before starting it, as the `migrate` service does in `compose.yaml`. The session cookie is set over HTTPS in a real deployment, so put the app behind HTTPS on any real host; the app does not terminate TLS.

Run the migrations, then the server, against the local database, for example:
`docker run --rm --env-file .env -e DATABASE_URL=postgres://postgres:change-me@host.docker.internal:5432/citations_needed citations-needed node dist/db/migrate.js`
`docker run --rm -p 3000:3000 --env-file .env -e DATABASE_URL=postgres://postgres:change-me@host.docker.internal:5432/citations_needed citations-needed`

Replace `change-me` with the `POSTGRES_PASSWORD` in your `.env`. `host.docker.internal` resolves on Docker Desktop; on Linux Docker Engine add `--add-host=host.docker.internal:host-gateway` to each `docker run`.
