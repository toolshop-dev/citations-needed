CREATE TABLE users (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    INTEGER NOT NULL
);

CREATE TABLE argument (
  id         INTEGER PRIMARY KEY,
  owner_id   INTEGER NOT NULL REFERENCES users(id),
  title      TEXT NOT NULL,
  text       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX argument_owner ON argument(owner_id);

CREATE TABLE claim (
  id          INTEGER PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users(id),
  argument_id INTEGER NOT NULL REFERENCES argument(id),
  parent_id   INTEGER REFERENCES claim(id),
  text        TEXT NOT NULL,
  evidence    TEXT,
  note        TEXT,
  recency     TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX claim_owner ON claim(owner_id);
CREATE INDEX claim_argument ON claim(argument_id);

CREATE TABLE run (
  id             INTEGER PRIMARY KEY,
  owner_id       INTEGER NOT NULL REFERENCES users(id),
  claim_id       INTEGER NOT NULL REFERENCES claim(id),
  prompt_version TEXT,
  plan_model     TEXT,
  plan_effort    TEXT,
  select_model   TEXT,
  select_effort  TEXT,
  queries_json   TEXT NOT NULL,
  created_at     INTEGER NOT NULL
);
CREATE INDEX run_owner ON run(owner_id);
CREATE INDEX run_claim ON run(claim_id);

CREATE TABLE work (
  id          INTEGER PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users(id),
  openalex_id TEXT NOT NULL,
  doi         TEXT,
  title       TEXT NOT NULL,
  fetched_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX work_owner_openalex ON work(owner_id, openalex_id);
CREATE UNIQUE INDEX work_owner_doi ON work(owner_id, doi) WHERE doi IS NOT NULL;

CREATE TABLE bookmark (
  id            INTEGER PRIMARY KEY,
  owner_id      INTEGER NOT NULL REFERENCES users(id),
  run_id        INTEGER REFERENCES run(id) ON DELETE SET NULL,
  work_id       INTEGER NOT NULL REFERENCES work(id),
  snapshot_json TEXT NOT NULL,
  notes         TEXT,
  status        TEXT,
  created_at    INTEGER NOT NULL
);
CREATE INDEX bookmark_owner ON bookmark(owner_id);
