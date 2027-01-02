---
name: worker-services
description: Run this repo's Tilt stack (database, migrate, app, Storybook) from a worker worktree with npm run up. Use when a worker needs the app or Storybook running, needs its URLs, a sign-in check, logs, a database reset, or a clean stop. Covers the worktree's generated worker ID and the limits that need the owner.
---

# Worker services

Steps for a worker to run its own copy of the stack, find its URLs, check it is up, and stop it cleanly. The README has the reference: "Running with Tilt" and "Worker worktrees and .env". Follow the steps here, and read the README for the detail behind a step, such as the signal rules for the launcher and the port rules for `TILT_PORT`.

Run every command from the worktree root. The compose project is named after the worktree directory, so `docker compose -f compose.yaml ...` from the worktree touches only that worktree's containers, network and `pgdata` volume. Never run compose or `docker volume` commands against another project's name.

## Worker IDs

A worktree's name is its worker ID, the first label of its names: `https://<ID>.app.citations-needed.localhost` and `https://<ID>.storybook.citations-needed.localhost`. `scripts/worker-id.sh --create`, which `npm run up` runs, makes the ID the first time Tilt loads the worktree and keeps it in `.worker-id` at the worktree root, which is git-ignored. Later runs, Tilt restarts and reloads use the same ID for as long as the worktree exists. Nothing else supplies it.

`scripts/worker-id.sh` prints the ID and changes nothing. Use it for URLs and cleanup: `ID=$(scripts/worker-id.sh)`. Before the first `npm run up` it has no ID, says so, and exits with status 1.

**What works:**

- `npm run up` starts `db`, `migrate`, `app`, the `portless` alias and Storybook. The Tilt UI is on the first free port from 10350.
- The app and Storybook have https names under the worktree's ID, with no port.
- The ID stays the same across Tilt restarts and reloads. Each worktree has its own ID.
- The app is also on `127.0.0.1` at the first free port from 3100, and Storybook on the first free port from 6006.
- Each worktree has its own compose project, network and `pgdata` volume, because the project name is the directory name. Reset, `tilt down` and the stop steps act only on that project.
- The database reset, logs, `tilt trigger`, and a TERM to the launcher work as described below.

**Limits, and what needs someone else:**

- **Sign-out needs a WorkOS registration for the worktree's origin.** Sign-out returns to `https://<ID>.app.citations-needed.localhost/login`. WorkOS must have that URL registered as a sign-out redirect before sign-out works there. A worker cannot register it, so ask the owner. Password sign-in at `/login` does not need it.
- **`.env` is not copied.** inky copies it into the worktrees it creates. A worktree that inky did not create has no `.env`, so you create one (see Before you start).
- **Aliases and containers are left behind.** Stopping Tilt does not remove portless aliases or the containers. They stay until you remove them, whatever ends the session. Remove them yourself (see Stop and clean up).
- **The portless system service** must already be running. Starting it needs sudo, so a worker reports it instead. Check with `portless doctor`.

## Before you start

1. Docker is running (`docker info` succeeds). `tilt`, `nc`, and `lockf` or `flock` are on the PATH. `npm run up` stops with a message when one is missing.
2. Install the dependencies once per worktree with `npm run setup`. Storybook needs them: without them it fails with `sh: storybook: command not found`.
3. `.env` must exist at the worktree root and hold the five keys Tilt requires: `POSTGRES_PASSWORD`, `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `APP_ORIGIN`, `WORKOS_COOKIE_PASSWORD`. When inky makes the worktree, it copies `.env` in. Otherwise create it from `.env.example`:
   - Set `POSTGRES_PASSWORD` to a generated value, for example `openssl rand -hex 24`. It may use only letters, digits and `- . _ ~`.
   - Set `WORKOS_COOKIE_PASSWORD` to at least 32 characters, for example `openssl rand -base64 36`.
   - Copy the WorkOS values from the owner, or from the main checkout's `.env` with `grep` into the file. Do not copy the whole main `.env`: it holds the production and backup keys, which the local stack does not need.
   - Leave out `SITE_ADDRESS`, `BACKUP_*` and `SCW_*`. Use placeholders for model keys unless a run calls a model.
   - Never print a value from `.env`. Check names only: `npm run env:check` lists missing keys by name, and the production keys show up there by design. `npm run stack:config` prints the resolved config with secrets redacted.
4. Give the worktree its own image name. Add `APP_IMAGE=citations-needed-<directory name>` to the worktree's `.env`, with the directory name in lowercase, because Docker image names must be lowercase. For a directory named `citations-needed-16`, the line is `APP_IMAGE=citations-needed-citations-needed-16`.
   - Why: without it, `app` and `migrate` build and tag the image `citations-needed`, and every checkout shares that tag. The main checkout's containers use it. A worktree's build moves the tag, so the next time the main checkout recreates its `app` or `migrate` container, it starts the worktree's build.
   - `.env.example` says to leave `APP_IMAGE` unset, because the deploy sets it for the Compose command. This line is a deliberate exception for worktrees. `compose.yaml` is the only file that reads it, and the Tiltfile never sets it.
   - Where inky makes the worktree, it copies `.env` from the main checkout, so add the line to the worktree's copy. Never put `APP_IMAGE` in the main checkout's `.env`: inky would copy the same value into every worker.
   - Check it with `npm run stack:config`, which prints each service's `image`. `app` and `migrate` should show your name, not `citations-needed`.
5. Nothing in WorkOS is created or changed by a worker. Sign-up is off, and the owner creates accounts.

## Start

1. From the worktree root, run `npm run up`. Before Tilt starts, the script prints `Tilt UI: http://localhost:<port>`. To pick the Tilt port, set `TILT_PORT`: `TILT_PORT=10400 npm run up`. Pass arguments after `--`. Never pass `--port`, and never run a bare `tilt up`.
2. In a terminal, run it in the foreground. From an agent shell, which has no terminal, run it as a background job with output to a file outside the repository (the system temp directory), and note the launcher's process id:
   `npm run up > "${TMPDIR:-/tmp}/worker-tilt.log" 2>&1 &`
   Then read that log with `tail`. Find the launcher with the check below, run from the worktree root. Every checkout's launcher has the same command line, so the check also compares the working directory. `scripts/tilt-up.sh` sets it to its checkout root. Only a pid the check prints belongs to this worktree:
   ```sh
   for p in $(pgrep -f 'scripts/tilt-up[.]sh'); do lsof -a -p "$p" -d cwd -Fn | grep -qxF "n$(pwd -P)" && echo "$p"; done
   ```
   The pattern is bracketed so that the check's own shell does not match it.
3. The first start builds the image, which takes minutes. Wait until the app logs a `listening` line, and until Storybook prints its address.

## Find the URLs

- **Tilt UI:** `http://localhost:<port>`, the address the script prints.
- **App:** `https://<ID>.app.citations-needed.localhost`, with no port. `<ID>` is the output of `scripts/worker-id.sh`.
- **App on 127.0.0.1:** `http://127.0.0.1:<port>`. Read the port with `docker compose -f compose.yaml port app 3000`, which prints `127.0.0.1:<port>`. A running app keeps its port until its container is removed.
- **Storybook:** `https://<ID>.storybook.citations-needed.localhost`.
- **Storybook on 127.0.0.1:** `http://127.0.0.1:<port>`. The port is the one in the log line `Storybook on 127.0.0.1:<port>`.

## Check it is up

1. The app: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:<app port>/login` prints `200`. Use `/login` to check liveness. `/api/health` is behind the session gate, so without a session it returns `401` and says nothing about the database.
2. Containers: `docker compose -f compose.yaml ps` shows `db` healthy, `app` up, and `migrate` exited with status 0.
3. Storybook: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:<storybook port>/` prints `200`.
4. The https name: `curl -sk https://<ID>.app.citations-needed.localhost/login`. The `-k` is for this check only, because curl may not trust the portless certificate. If you need the certificate to be trusted, check `portless doctor`. Do not change the system trust store.
5. A resource's state: the Tilt UI, or `TILT_PORT=<port> tilt get uiresources` for the names.

## Sign in

- The sign-in is the password form at `/login`. It needs an existing account. Get a test account from the owner and keep its password out of every file, log and command. Do not create an account. Sign-up is off.
- Sign-in needs no WorkOS redirect or callback. Sign-out is a `POST` to `/logout`, and it returns to `<APP_ORIGIN>/login`. That origin must be registered as a sign-out redirect in WorkOS, as the README's Authentication section says.
- Seeded data belongs to the owner named by `SEED_WORKOS_USER_ID` in `.env`, or to `seed-owner` when it is empty. To see the seeded data, set `SEED_WORKOS_USER_ID` to the WorkOS user ID of the account you will sign in with, before the reset. Any other account starts with an empty library.

## Logs

- All services: `docker compose -f compose.yaml logs -f app migrate db`, from the worktree. The Tilt UI shows the same output per resource.
- One request: every response has an `X-Request-Id` header. Run `docker compose -f compose.yaml logs app | grep <request-id>`.
- Lines are JSON, because the image sets `NODE_ENV=production`. The levels and what each one means are in the README's Reading the logs section.
- Secrets are removed from the log lines. Do not echo the raw output of `docker compose config`: it holds the values.

## Reset the database

1. Trigger the reset: `TILT_PORT=<port> tilt trigger db-reset`, or click `db-reset` in the Tilt UI. It is a manual resource. It removes this worktree's `pgdata` volume, starts `db`, runs the migrations, and seeds.
2. The seed writes 2 arguments, 4 claims, 3 works and 2 bookmarks, owned by one user. Check with `docker compose -f compose.yaml exec -T db psql -U postgres -d citations_needed -tAc "select count(*) from argument"`.
3. The reset also stops `app` and `migrate`. Start them again: `TILT_PORT=<port> tilt trigger app`.
4. The script refuses, and changes nothing, when the volume belongs to another checkout or has no container to show which checkout made it. Then stop and tell the owner. If no container shows the checkout, run `docker compose -f compose.yaml up -d db` from this worktree, then trigger `db-reset` again.
5. Never run the reset on the main checkout from a worker. That button needs a second confirmation, and a worker must not pass it.

## Stop and clean up

1. Stop Tilt: Ctrl-C in the foreground, or `kill -TERM <launcher pid>`. Signal only a pid that the check in the Start step printed for this worktree. Re-run that check to find it. Never signal a pid from a plain `pgrep -f scripts/tilt-up.sh`, because other checkouts' launchers match it too. Storybook stops with Tilt. The containers and aliases stay.
2. Stop the containers and keep the data: `TILT_PORT=<port> tilt down`. The `pgdata` volume survives. Set `TILT_PORT` as the README says for tilt commands, so the command reaches your Tilt and not another one. With no Tilt running, `tilt down` removed the containers and network and kept the volume.
3. Delete the data, when the task is done: run `docker compose -f compose.yaml down -v` from the worktree. This removes only this project's containers, network and volume. Never run `docker volume rm` by name, and never prune.
4. Remove the portless aliases you registered: `portless alias --remove <ID>.app.citations-needed` and `portless alias --remove <ID>.storybook.citations-needed`, where `<ID>` is `scripts/worker-id.sh`'s output. Portless lowercases names. Removing the mixed-case name the script set worked when tested. Check with `portless list`. A route left behind shows in `portless doctor` as pointing at a port with nothing listening.
5. Remove the worktree's image after step 3, because Docker refuses to remove an image that a container uses: `docker image rm citations-needed-<directory name>`. Never remove the `citations-needed` tag, because the main checkout uses it.
6. Confirm nothing is left. The project name is the worktree directory name in lowercase, with only letters, digits, `-` and `_` kept:
   `docker ps -a --filter label=com.docker.compose.project=<project>` should print nothing.
7. `.env` and `.worker-id` are git-ignored and stay unless the task says to delete them. Deleting `.worker-id` gives the worktree a new ID on its next `npm run up`, and the old aliases stay until removed.

## Common failures

| Message or symptom | Cause | Fix |
| --- | --- | --- |
| `Missing or empty in .env: ...` | A required key is missing or empty | Set those keys in `.env`, then `npm run up` again |
| `POSTGRES_PASSWORD in .env may only contain ...` | Characters that are not safe in `DATABASE_URL` | Generate a new password with letters and digits only |
| `worker-id.sh: .worker-id does not hold a worker ID` | The file was edited or damaged, so the Tilt load stops | Stop the stack, delete `.worker-id`, then `npm run up` makes a new ID and the names change. Remove the old aliases |
| `worker-id.sh: this worktree has no worker ID yet` | `scripts/worker-id.sh` ran before the first `npm run up` | Run `npm run up`, or `scripts/worker-id.sh --create`, to make the ID |
| `worker-id.sh: the main checkout has no worker ID` | The script ran in the main checkout | Expected. Run it in a worktree |
| `sh: storybook: command not found` | No `node_modules` in `web/` | `npm run setup`, then `TILT_PORT=<port> tilt trigger storybook` |
| `TILT_PORT=<port>: another tilt-up run holds that port` or `something already listens` | The port is taken | Use another `TILT_PORT`, or find the owner with `lsof -nP -iTCP:<port> -sTCP:LISTEN` |
| `no free port from 10350 ...` | Many Tilts are running | Stop one of your own, not another checkout's |
| `no free port from 3100 ...` for the app | Many apps are running | Stop a stack you started |
| `db-reset refuses: volume ... belongs to another checkout` | Two checkouts share a directory name, so they share a project | Stop. Do not work around it. Tell the owner |
| `db-reset refuses: ... has no container to show which checkout made it` | The volume has no container | `docker compose -f compose.yaml up -d db`, then `db-reset` again |
| `portless doctor` does not show the proxy responding on port 443 | The portless system service is not running | Report it. Starting it needs sudo, so do not start it yourself |
| `portless doctor` warns that a route points at a port with nothing listening | An alias from a stopped run | `portless alias --remove <name>` |
| Storybook link returns 502 | Storybook is stopped | `TILT_PORT=<port> tilt trigger storybook` |
| `docker` commands fail | Docker is stopped | Start Docker, then `npm run up` again |
| `invalid reference format: repository name (library/<name>) must be lowercase` | The directory name in `APP_IMAGE` has an uppercase letter | Lowercase the name in `APP_IMAGE`, then `npm run up` again |
| `npm run stack:config` shows `citations-needed` for `app` or `migrate` | `APP_IMAGE` is missing or misspelled in this worktree's `.env` | Add the line from Before you start, then `npm run up` again |
| The main checkout's `app` or `migrate` image changed after a recreate, or `docker image inspect citations-needed:latest` shows a new ID | A worktree ran `npm run up` without `APP_IMAGE`, so the shared tag moved | Set `APP_IMAGE` in this worktree and tell the owner. Do not rebuild the main checkout's image yourself |
| `conflict: unable to delete citations-needed-<directory name>:latest (must be forced) - container ... is using its referenced image` | This worktree's containers still exist | Run `docker compose -f compose.yaml down -v` from the worktree, then remove the image. Do not use `-f` |
