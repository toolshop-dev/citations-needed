# citations-needed

## Local setup

Needs Node 24 and Docker (for the local Postgres).

1. `docker compose up -d db` starts Postgres 17 on localhost:5432 with the credentials in `compose.yaml` (local development only).
2. `cp .env.example .env` and replace the placeholders. `DATABASE_URL` must point at the database above, and each `AUTH_PASSWORD_*` must be a password you choose. `.env` is git-ignored; never commit it.
3. `npm run setup` installs the web and server dependencies (once).
4. `npm --prefix server run migrate` creates the tables in `DATABASE_URL` (safe to run again).
5. `npm run dev` starts the server on http://localhost:3000 and the front end on http://localhost:5173. Every request asks for one of the two users' basic-auth credentials.

## Authentication

Basic auth with two users, from `AUTH_USER_ONE`/`AUTH_PASSWORD_ONE` and `AUTH_USER_TWO`/`AUTH_PASSWORD_TWO`, is the interim strategy. Proper accounts and social login (OAuth) are planned and will replace it. Until then, the front end and the API both require credentials: the dev server (`npm run dev`, read from `.env`) and the deployed image (read from its environment). Both refuse to start if any of the four variables is missing.

## Building the image

`docker build -t citations-needed .` builds the front end and the server into one image.

The image takes its configuration only from the environment: `DATABASE_URL`, `AUTH_USER_ONE`, `AUTH_PASSWORD_ONE`, `AUTH_USER_TWO`, `AUTH_PASSWORD_TWO` and optionally `PORT` (default 3000). It runs the migrations, then the server. Basic auth sends credentials on every request, so put it behind HTTPS on any real host; the app does not terminate TLS.

Run it against the local database, for example:
`docker run --rm -p 3000:3000 --env-file .env -e DATABASE_URL=postgres://postgres:postgres@host.docker.internal:5432/citations_needed citations-needed`
