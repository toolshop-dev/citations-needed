# citations-needed

## Local setup

Needs Node 24 and Docker (for the local Postgres).

1. `cp .env.example .env` and replace the placeholders. `POSTGRES_PASSWORD` is the database password, and `DATABASE_URL` must use the same password and point at the database in step 2. `POSTGRES_PASSWORD` may use only letters, digits and - . _ ~, because it goes into `DATABASE_URL` unescaped. Compose itself does not check this. The `WORKOS_*` keys come from your WorkOS application (see Authentication). `.env` is git-ignored; never commit it. Which variables each container gets: `db` gets `POSTGRES_PASSWORD`; `migrate` and `app` get every key in `.env` plus `DATABASE_URL`, built from `POSTGRES_PASSWORD` (they run only under Tilt). `compose.yaml` sets `PORT` to 3000 for `app`, which overrides a `PORT` in `.env`. Compare by hand after pulling a change to `.env.example`: re-check `.env` against `.env.example` and copy any new key across. `tilt up` checks the required keys only. `npm run stack:config` prints the stack's resolved config with secret values redacted, so you can see what each container gets without printing the secrets. A worker worktree's `.env` is copied by inky or made by `npm run up`; see [Worker worktrees and .env](#worker-worktrees-and-env).
2. `docker compose -f compose.yaml -f compose.dev.yaml up -d db` starts Postgres 17 on localhost:5432 (local development only). The Tilt stack reads `compose.yaml` alone, so it has no host port for the database.
3. `npm run setup` installs the web and server dependencies (once).
4. `npm --prefix server run migrate` creates the tables in `DATABASE_URL` (safe to run again).
5. `npm run dev` starts the server on http://localhost:3000 and the front end on http://localhost:5173. Open http://localhost:5173: without a session you are sent to the sign-in form at /login. Port 3000 is also the Tilt app port, so stop one before starting the other.

## Running with Tilt

Needs Docker and [Tilt](https://docs.tilt.dev/install.html). Start Tilt with `scripts/tilt-up.sh`, which runs `tilt up` on a free port, so two checkouts can run Tilt at the same time (step 2). The stack is the one in `compose.yaml`: the database, a `migrate` service that applies the migrations once, then the app once the migrations have finished. The app takes a free 127.0.0.1 port from 3100 up when Tilt starts, and keeps it while its container runs. The `portless` resource routes it to the app's name, and the `storybook` resource runs Storybook and routes it to the Storybook name. The portless system service on port 443 runs the proxy with HTTPS, so nothing here starts it; see `scripts/portless-alias.sh`. Every name is served over `https://` with no port in the URL:

| Checkout | App | Storybook |
| --- | --- | --- |
| Main (`citations-needed`) | https://app.citations-needed.localhost | https://storybook.citations-needed.localhost |
| Worktree (`<ID>`, see below) | https://<ID>.app.citations-needed.localhost | https://<ID>.storybook.citations-needed.localhost |

A worktree takes its name from its worker ID, which `scripts/worker-id.sh` makes the first time Tilt loads the worktree. The ID is 8 characters: a lowercase letter, then seven lowercase letters or digits. It is kept in `.worker-id` at the worktree root, which is git-ignored, so the ID stays the same across Tilt restarts and reloads for as long as the worktree exists. Nothing else supplies it: no environment variable is read. `scripts/worker-id.sh` prints the ID and changes nothing, so a script or a person can use it in a URL. Storybook starts on the first free port from 6006 up and runs with `--exact-port`, so `scripts/storybook.sh` points the Storybook name at the port it actually uses. The Tilt UI links to the names it bound. The `portless` resource runs `scripts/portless-alias.sh --watch`, so it re-aliases the name whenever the app's port changes, for example after the app container is recreated.

Every worktree gets its own worker ID the first time Tilt loads it, so its names are https too, as above. The main checkout has no worker ID and keeps the `app.citations-needed` and `storybook.citations-needed` names. A worktree's `app` and `migrate` images are named `citations-needed-<ID>`, and Tilt sets that name, so nothing goes in `.env` and the shared `citations-needed` image stays the main checkout's. The app and Storybook are also reachable on 127.0.0.1: the app at the port `docker compose -f compose.yaml port app 3000` prints, and Storybook at the port in its start line. Every new worktree needs `npm run setup` once before Storybook starts. `.claude/skills/worker-services/SKILL.md` has the steps for a worker.

Sign-in needs no WorkOS redirect or callback, so a worktree needs no sign-in step in WorkOS. Tilt sets a worktree's `APP_ORIGIN` to its own origin through `PORTLESS_ORIGIN`, for example `https://<ID>.app.citations-needed.localhost`, and sign-out returns to `<APP_ORIGIN>/login`. That sign-out redirect is a WorkOS step: register it for each origin you use, as described under Authentication.

1. In the main checkout, `cp .env.example .env` and set `POSTGRES_PASSWORD` and the `WORKOS_*` values. A worktree needs no `.env` from you: `npm run up` makes one when the worktree has none, and copies the WorkOS API key only when it is a test key (see [Worker worktrees and .env](#worker-worktrees-and-env)). `APP_ORIGIN` is not required under Tilt: Tilt sets each checkout's origin from `PORTLESS_ORIGIN`, so the value in `.env` is used only by `npm run dev`. `POSTGRES_PASSWORD` may use only letters, digits and - . _ ~, because it goes into `DATABASE_URL` unescaped. `tilt up` refuses any other value, but Compose itself does not check this. The containers take `DATABASE_URL` from the compose file, so the one in `.env` is not used by this stack. Which variables each container gets: `db` gets `POSTGRES_PASSWORD`; `migrate` and `app` get every key in `.env` plus `DATABASE_URL`, built from `POSTGRES_PASSWORD`. `compose.yaml` sets `PORT` to 3000 for `app`, which overrides a `PORT` in `.env`. `tilt up` names any required key that is missing or empty in `.env`, and then stops. Compare by hand after pulling a change to `.env.example`: re-check `.env` against `.env.example` and copy any new key across, because Tilt checks only the required keys.
2. `npm run up` (which runs `scripts/tilt-up.sh`) runs `tilt up` on the first free port from 10350 and prints the Tilt UI URL, for example `http://localhost:10350`. Run `npm run up` in the foreground, not with `&` from an interactive shell: a backgrounded run may be stopped by the terminal (SIGTTIN or SIGTTOU), and the script stops with it. Use it instead of a bare `tilt up`: a bare `tilt up` asks for port 10350 unless `TILT_PORT` is set in its environment, so it fails while another checkout's Tilt holds that port. To pick the port yourself, set `TILT_PORT`, for example `TILT_PORT=10400 scripts/tilt-up.sh`. Do not pass `--port` through npm. With `--port 9999`, npm passes only the bare `9999` on, which the script refuses; with `--port=9999` or a bare `--port`, npm drops the argument, so the script never sees it. The script also refuses `--port` when run directly, because tilt would use the last `--port` and not the port the script checked. Set the port with `TILT_PORT` instead, for example `TILT_PORT=10400 npm run up`. Arguments to npm must come after `--`: `npm run up -- --stream=false` passes `--stream=false` to `tilt up`, but `npm run up --stream=false` is taken by npm and never reaches tilt. The script also refuses a non-empty `TILT_PORT` that is not a port number, or that something already listens on or another `tilt-up.sh` run holds. An empty `TILT_PORT`, `TILT_START_PORT` or `TILT_PORT_LOCK_DIR` counts as unset, as it does in shell and npm defaults, so `TILT_PORT=` runs the search. Tilt shows each service's status and prints the dashboard address. TERM and HUP sent to the script are forwarded to Tilt (not under nohup, which ignores HUP). Ctrl-C in the terminal reaches Tilt once, through the terminal's foreground process group, and the script does not forward that INT again. The script forwards INT only when it is not in that foreground group, so an INT sent to the script from another process while the script is the foreground job is not forwarded: use TERM for that. A background job of a non-interactive shell starts with INT ignored, and a shell cannot trap an ignored signal, so such a script ignores INT. The script exits when Tilt has. A port is held by a lock that the OS releases when its holder exits, so a run killed with `kill -9` leaves nothing to remove by hand. The script holds the lock for as long as its Tilt runs, and the lock ends when the script exits, after its Tilt has exited. Tilt does not inherit the lock, so a process that Tilt started and left running cannot keep the port locked. If the script is killed while its Tilt is still running, the lock is released, and the next run does not take that port while the Tilt still listens on it, because the port check refuses it. Once that Tilt has exited, the next run takes the port at once.
3. On a worktree, first run the owner check under [Worker worktrees and .env](#worker-worktrees-and-env) while its containers still exist, and run `tilt down` only if it passes. `tilt down` stops the stack and keeps the database; the `pgdata` volume survives. If another checkout shares the directory name, `tilt down` would also stop that checkout's containers, which is why the check comes first.
4. To start from an empty database, run `docker compose down -v`. It deletes the `pgdata` volume, so the next `tilt up` creates the tables again. On a worktree, run it only after the owner check in item 3 has passed, because `down -v` also removes every container of the project, including another checkout's. Run the same reset after changing `POSTGRES_PASSWORD`: Postgres reads it only when it first creates the database, so editing `.env` alone does not change the password of an existing volume. In the Tilt UI, the `db-reset` resource does this for the checkout and seeds the database. On the main checkout it is a button that needs a second click (see Resetting the database).

To find the port of a Tilt that is already running, run `lsof -nP -iTCP -sTCP:LISTEN | grep tilt`. Each listening Tilt has a line that shows the port it listens on, and that port is its UI at `http://localhost:<port>`. This works however the Tilt was started. A Tilt started by `scripts/tilt-up.sh` also has `--port` in its arguments, which `ps -axo pid,args | grep '[t]ilt up'` shows: the number after it is its port. A Tilt started by hand with `--port` is on the port after that flag, because `--port` overrides `TILT_PORT` (tilt's own help says so). A Tilt started by hand without `--port` is on the port in `TILT_PORT` from its environment if that is set, and otherwise on 10350. The environment is not in the arguments, so confirm such a Tilt's port in its `lsof` line. To run a `tilt` CLI command against a Tilt on another port, set `TILT_PORT` to that port for the command, for example `TILT_PORT=10351 tilt get uiresources`.

### Resetting the database

In the Tilt UI, `db-reset` clears this checkout's database and seeds it again (on a worktree it is a resource; on the main checkout it is a button, see below). It is manual: it runs only when you trigger it from the Tilt UI, not on a reload. It runs `scripts/db-reset.sh`, which first checks the compose project's `pgdata` volume and then runs `docker compose -f compose.yaml down -v`.
What is guaranteed: the reset removes only the `pgdata` volume of this checkout's compose project. It refuses, and changes nothing, when that volume's containers were made from another checkout directory, or when no container shows which checkout made it (then run `docker compose -f compose.yaml up -d db` from this checkout, and run the reset again).
What is not guaranteed: the compose project name is the checkout directory's basename, so two checkouts with the same directory name share one project, one `pgdata` volume and one Tilt stack. The refusal stops the reset from clearing the other checkout's volume, but it does not separate the two stacks. Renaming the project would orphan existing volumes, so that is a follow-up.
Then it starts `db`, runs the migrations, and seeds the database. The seed runs in one transaction, so a failed seed leaves no rows. If the reset fails after the volume is removed, rerun `db-reset`: it removes the volume again and runs every step. The `down -v` also stops `app` and `migrate`, so start `app` again from the Tilt UI when the reset finishes.

On the main checkout, `db-reset` is a button in the Tilt UI's navigation bar, and it needs a second click, so the main database is never cleared by accident. The first click only asks. Its label names the checkout and its `pgdata` volume, for example `Reset database: clears checkout citations-needed and volume citations-needed_pgdata`, so the second click confirms that deletion. The button runs `scripts/db-reset.sh --confirmed --project NAME`, where NAME is the project in the label: the checkout directory's basename, lowercased, with only letters, digits, `_` and `-` kept, and with leading `_` and `-` removed, as Compose does. The script refuses unless the project it finds is NAME, and it refuses without the confirmation, so running it by hand on the main checkout changes nothing. It prints the checkout and volume it clears before the reset starts. A worktree's `db-reset` is a manual resource with no confirmation.

The seed (`server/src/db/seed.ts`, run as `node dist/db/seed.js` in the `migrate` container) writes 2 arguments, 4 claims, 3 works and 2 bookmarks, with their links, all owned by one user. Each seeded bookmark has its own run row. That owner's WorkOS user ID is `SEED_WORKOS_USER_ID` from `.env` when it is set, and `seed-owner` otherwise. The data is invented and holds no credentials or personal data. The seed refuses a database whose `users` table is not empty, so to seed again, run the reset rather than the seed alone.

## Worker worktrees and .env

inky copies the repo-root `.env` into each new worker worktree when it spawns a worker. The stream profile's env list includes `.`, so the copy comes from the main checkout first. A worker does not copy `.env` by hand.

- `.env` is git-ignored and never committed. The main checkout's `.env` is the source for every copy.
- inky does not check the keys when it copies. A stale main `.env` is copied as it is, so run `npm run env:check` in a new worker worktree to see which keys are missing.
- When `.env.example` gains a key, copy the key into the main checkout's `.env` yourself, keeping the value you set, then run `npm run env:check` in the main checkout.
- inky never overwrites a worktree's existing `.env`. An existing worker worktree needs the new key copied by hand too, then `npm run env:check` in that worktree.
- No key is marked as shared (inky's `--shared`). inky does not copy from a worktree whose `.env` sets a shared key. Marking the API keys shared would leave a worker with no copy source once the main `.env` holds them.
- A worktree with no `.env` gets one from `npm run up`, the first time Tilt loads it. `scripts/worktree-env.mjs` makes it. It generates `POSTGRES_PASSWORD` and `WORKOS_COOKIE_PASSWORD`, and copies only `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `SEED_WORKOS_USER_ID`, `OPENALEX_API_KEY` and `OPENALEX_MAILTO` from the main checkout's `.env`, and only the ones it sets. Only a test key is copied: `WORKOS_API_KEY` must start with `sk_test_`, or the run stops, names the key and writes nothing. So every new worktree receives the main checkout's WorkOS API key when it is a test key. If the main checkout's key is not a test key, put a test-environment key in its `.env`, or write this worktree's `.env` yourself with a test key. The model, Scaleway, backup and production keys are not copied, and neither is `APP_IMAGE`. The file is mode 600 and git-ignored, and its values are never printed.
- `npm run up` never overwrites a worktree's `.env`, and never changes the main checkout's `.env`. If the main checkout has no `.env`, or leaves `WORKOS_CLIENT_ID` or `WORKOS_API_KEY` empty, the run stops and names the key, and it creates nothing.
- If a worktree's `.env` was deleted but its `pgdata` volume still exists, `npm run up` stops and names the volume. It deletes nothing. Put back the `.env` the worktree used. It gives the removal commands below only when every container on that volume was made from this worktree; otherwise it names the other checkout and gives none. To start clean, and only if its data can go, first check the owner: run `docker ps -a --filter label=com.docker.compose.project=<project> --format '{{.Label "com.docker.compose.project.working_dir"}}'` and `docker ps -a --filter volume=<project>_pgdata --format '{{.Label "com.docker.compose.project.working_dir"}}'`. Every printed line must equal this worktree's directory (`pwd` or `pwd -P`), and at least one must print. Otherwise run none of the commands below and tell the owner: a checkout with the same directory name shares the project, and these commands would remove its containers and data too. If the check passes, stop Tilt and remove the project's containers first, then its volume: `docker ps -aq --filter label=com.docker.compose.project=<project> | xargs -r docker rm -f`, then `docker volume rm <project>_pgdata`. Docker refuses the volume while a container uses it, even a stopped one. Neither command needs `.env`.
- A `.env` that inky copies into a worktree is the whole copy of the main checkout's `.env`, which holds the production and backup keys. Tilt reads that file as it is; the allowlist above applies only when Tilt makes the file.

## Authentication

Sign-in uses WorkOS AuthKit, with email and password only. The sign-in is the password form at `/login`, which posts to `POST /api/sign-in`; no WorkOS redirect or callback URI is needed. Sign-up is off: public sign-up is turned off in the WorkOS environment, by turning off the "Sign up" setting in the WorkOS dashboard's authentication section. The app has no sign-up page or route, and the owner creates every account by hand.

A headless client can also sign in with `POST /api/sign-in`, sending JSON `{"email", "password"}`. Success returns `200 {"status":"ok"}` and sets the same session cookie as the sign-in page. Refusals: `400 invalid_request` (missing or non-string fields, or malformed JSON), `413 payload_too_large` (body over 100kb), `401 invalid_credentials` (the error never says which of email or password was wrong), `403 email_verification_required` or `403 not_permitted` (the account must use SSO or another method), `429 rate_limited` (with `retryAfter` and a `Retry-After` header when WorkOS gives a wait), and `503 unavailable` (WorkOS is unreachable or the client is misconfigured). A `403 email_verification_required` also carries `pendingAuthenticationToken` and `userId` (null when WorkOS sends none), and no session is set. When WorkOS sends a user ID, the 403 also sets a `wos-pending` cookie (HttpOnly, SameSite=Lax, Path=/api/sign-in, Max-Age=600, and Secure over https). Its value is the user ID, base64url-encoded, with an HMAC-SHA256 over it keyed from the cookie password, so the server can check it without storing anything. Finish that sign-in with `POST /api/sign-in/verify`, sending JSON `{"pendingAuthenticationToken", "code"}` with the six-digit code from the email. Success returns `200 {"status":"ok"}` and sets the session cookie. Refusals: `400 invalid_code` (a code WorkOS refuses, expired ones included; this mapping is inferred, as WorkOS documents no separate expired-code error), `400 invalid_request` (missing or non-string fields), and `503 unavailable`. To send the code again, `POST /api/sign-in/resend` with no body. The user is the one the `wos-pending` cookie names: a browser sends it on its own, and a headless client must send it back as a `Cookie` header. A `userId` in the body is ignored. Success returns `200 {"status":"sent"}`. Refusals: `401 unauthenticated` (no cookie, or a cookie whose value does not check; WorkOS is not called), `429 rate_limited` (with `retryAfter` and a `Retry-After` header when WorkOS gives a wait), `400 invalid_request` (WorkOS refuses the request with a 4xx other than 429, which includes a user it does not know, so the answer does not say whether a user exists), or `503 unavailable` (WorkOS is unreachable, or the client is misconfigured).

Keys in `.env` (see `.env.example`):

- `WORKOS_CLIENT_ID` and `WORKOS_API_KEY`: from the WorkOS dashboard. Keep the API key secret.
- `APP_ORIGIN`: the origin the browser uses for the app, required. Use `http://localhost:5173` for `npm run dev`. Tilt sets it per checkout (`https://app.citations-needed.localhost` for the main checkout, and `https://<ID>.app.citations-needed.localhost` for a worktree), and production uses `https://<SITE_ADDRESS>`.
- `WORKOS_COOKIE_PASSWORD`: seals the session cookie; at least 32 characters, for example from `openssl rand -base64 32`.

Register the sign-out redirect in WorkOS as `<APP_ORIGIN>/login` for each origin you use (for example `http://localhost:5173/login` for `npm run dev`, and `https://<SITE_ADDRESS>/login` in production), so that signing out returns to the sign-in page. The sign-in callback URIs are removed from WorkOS: the wildcard `https://*.app.citations-needed.localhost/callback`, the main checkout's `https://app.citations-needed.localhost/callback`, and any others, because sign-in no longer redirects through WorkOS.

### Creating an account by hand

Sign-up is off, so the owner creates each account in the WorkOS dashboard: open Users, create the user with the account's email address and a password. The first sign-in creates that user's owner row, which starts empty. Nothing is added to the database by hand.

Migration 0011 needs every existing owner row to have a WorkOS user ID. It refuses to run otherwise, so sign in as each existing owner before that migration.

The session cookie is HttpOnly and SameSite=Lax, and Secure when `APP_ORIGIN` is https. Sign-out is a POST, so a link cannot end a session.

## Reading the logs

The server writes one line per event. In production (`NODE_ENV=production`, which the Dockerfile sets) each line is a JSON object with `level`, `time`, `msg` and `requestId`. Any other environment writes readable text with the same fields.

Every response carries an `X-Request-Id` header. An error response's JSON carries the same value as `requestId`. To find a request's logs, take that ID and search the server's log for it, for example `docker compose logs app | grep <request-id>`. Every line written while the request ran carries the ID. A caller may send its own `X-Request-Id` of up to 64 letters, digits, `_` or `-`; any other value is replaced.

The levels:

- `debug`: development only. A trace line as each request starts. Not written in production.
- `info`: each request completed, the server starting, each model call that was made (not each cache hit), and each successful OpenAlex search.
- `warn`: a sign-out where WorkOS gave no end-session URL. The local session still ends, and the user goes to `/login`. Also a refused `POST /api/sign-in` for wrong credentials, a verification or SSO requirement, or a rate limit (`sign-in refused`), and a refused code or resend at `POST /api/sign-in/verify` or `/resend` (`verification refused`, `verification resend refused`).
- `error`: a request, stage or database connection that failed. For an OpenAlex or model failure the line names the service (`openalex` or `model`) with its status and message. For a WorkOS failure it names `workos` with its status and code, never the message. A `POST /api/sign-in` that answers `503 unavailable`, including a misconfigured client (bad API key or client ID), is also logged here.

Secrets (API keys, the cookie password and session cookies) are removed from every line, and the sign-in code is never logged. The provider's and OpenAlex's bodies are cut to 300 characters.

## Building the image

`docker build -t citations-needed .` builds the front end and the server into one image. This is the main checkout's command. A worktree does not need it: Tilt builds the worktree's image as `citations-needed-<ID>`. A by-hand build in a worktree must use that worktree's own name, `docker build -t citations-needed-$(scripts/worker-id.sh) .`, because the shared `citations-needed` tag is the main checkout's.

The image takes its configuration only from the environment: `DATABASE_URL`, `APP_ORIGIN`, `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `WORKOS_COOKIE_PASSWORD` and optionally `PORT` (default 3000). Its command starts the server only. Migrations are a separate step: run `node dist/db/migrate.js` in the image before starting it, as the `migrate` service does in `compose.yaml`. The session cookie is set over HTTPS in a real deployment, so put the app behind HTTPS on any real host; the app does not terminate TLS.

Run the migrations, then the server, against the local database, for example:
`docker run --rm --env-file .env -e DATABASE_URL=postgres://postgres:change-me@host.docker.internal:5432/citations_needed citations-needed node dist/db/migrate.js`
`docker run --rm -p 3000:3000 --env-file .env -e DATABASE_URL=postgres://postgres:change-me@host.docker.internal:5432/citations_needed citations-needed`

Replace `change-me` with the `POSTGRES_PASSWORD` in your `.env`. `host.docker.internal` resolves on Docker Desktop; on Linux Docker Engine add `--add-host=host.docker.internal:host-gateway` to each `docker run`.

## Provisioning the host

The playbook in `ansible/` prepares a new Ubuntu VPS: a `deploy` user, SSH with root login and passwords turned off, ufw allowing only ports 22, 80 and 443, fail2ban, unattended upgrades, Docker from the Ubuntu archive, and a 2 GB swap file at `/swapfile`, created once, with swappiness lowered; a different swap size on a host is refused by the playbook, not applied, and the operator must remove the file by hand. Run it from your own machine, in the `ansible` directory, with Ansible installed. Install its collections first:

    ansible-galaxy collection install -r ansible/requirements.yml

Before the first run, replace the `ansible_host` addresses in `ansible/inventory/hosts.yml` with the staging and production addresses. The playbook reads your public key from `~/.ssh/id_ed25519.pub`; change `operator_pubkey_path` in `ansible/group_vars/all.yml` if the key is elsewhere.

The first run connects as root, since the deploy user and its key do not exist yet. Run it against staging, then production:

    cd ansible
    ansible-playbook -i inventory/hosts.yml site.yml -e ansible_user=root --limit staging

The run turns root login off, so every later run connects as `deploy`, which the inventory sets. Run it again without the override:

    ansible-playbook -i inventory/hosts.yml site.yml --limit staging

A second run should change nothing. If it reports changes, read them before going on. Use `--limit production` for the production host.

Put `.env` on the host by hand, as in the next section. The playbook does not create it.

These points matter for the firewall:

- ufw allows only 22, 80 and 443. The same three ports are open over IPv6, because ufw's IPv6 setting is on by default.
- Docker publishes container ports through its own firewall rules, which ufw does not filter. A new `ports:` entry in compose must bind to `127.0.0.1`, as `app` does, or be covered by a ufw rule.
- The deploy user has passwordless sudo, and the docker group is root-equivalent too. Anyone with the deploy key controls the host.

## Deploying to Scaleway

The host needs Docker with the `docker compose` plugin, and this repo checked out.
The production stack is `compose.yaml` plus `compose.prod.yaml`.
Caddy serves HTTPS on ports 80 and 443. `app` publishes only on 127.0.0.1, on a random host port, so it is not reachable from outside the host. Postgres runs on the same host with no published port.
Any other process on the host can reach that loopback port; that is accepted.

The deploy keys, their inventory and the rotation and break-glass runbook are in [docs/deploy-keys.md](docs/deploy-keys.md).

Put these in `.env` on the host. Copy `.env.example` to `.env` and replace every placeholder:

- `SITE_ADDRESS`: the public host name Caddy serves and gets a certificate for. Point its DNS at the host before the first start.
- `POSTGRES_PASSWORD`: the database password, letters, digits and - . _ ~ only, as in the local setup.
- `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `WORKOS_COOKIE_PASSWORD`: the WorkOS AuthKit sign-in values, as in the local setup.
- `APP_ORIGIN`: the public origin for this host, `https://<SITE_ADDRESS>`, set by `compose.prod.yaml`. Register `https://<SITE_ADDRESS>/login` as a sign-out redirect in WorkOS.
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

### Deploying with Ansible

`ansible/deploy.yml` is an alternative to the manual commands above.
It clones or updates the repo in `/home/deploy/citations-needed`.
It starts the stack with `compose.yaml` and `compose.prod.yaml`, and checks that `db`, `app`, `caddy` and `backup` are running.
Run it from your own machine, in the `ansible` directory, after the host is provisioned:

    cd ansible
    ansible-playbook -i inventory/hosts.yml deploy.yml --limit staging -e app_digest=sha256:<64 hex digits of the image the build pushed>

The digest is required: the playbook pulls the image by digest and refuses to run without a valid one. Read it from the staging workflow's build job output, or from the registry.

For production, run the same command with `--limit production` and the production digest:

    ansible-playbook -i inventory/hosts.yml deploy.yml --limit production -e app_digest=sha256:<64 hex digits>

Put `.env` at `/home/deploy/citations-needed.env` on the host (`app_env_file` in `ansible/group_vars/all.yml`), not in the checkout.
The playbook refuses to run without it, and changes nothing when it is missing.
The playbook links that file into the checkout as `.env`.

`app_ref` in `ansible/inventory/hosts.yml` picks the git ref to deploy. It is `main` for now; set a tag or commit for each host.

A second run with the same ref should report `changed=0`, except for a rebuild that a changed image needs.

After a deploy, run the checks in [docs/deploy-verification.md](docs/deploy-verification.md).
