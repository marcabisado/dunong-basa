-- Dunong Basa central records. Each organization (church or school) is a separate space.
CREATE TABLE orgs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,              -- church | school
  contact_name TEXT NOT NULL,
  contact TEXT NOT NULL,           -- email or mobile number
  city TEXT NOT NULL,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | active | suspended | rejected
  code TEXT UNIQUE,                -- join code tutors type in
  pin_hash TEXT,                   -- coordinator PIN (hashed)
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE TABLE tutors (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES orgs(id),
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_seen TEXT
);
CREATE TABLE groups_ (
  org_id TEXT NOT NULL, id TEXT NOT NULL, tutor_id TEXT NOT NULL,
  name TEXT NOT NULL, lesson INTEGER, removed INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL,
  PRIMARY KEY (org_id, id)
);
CREATE TABLE children (
  org_id TEXT NOT NULL, id TEXT NOT NULL, tutor_id TEXT NOT NULL, group_id TEXT,
  name TEXT NOT NULL, level TEXT NOT NULL, removed INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL,
  PRIMARY KEY (org_id, id)
);
CREATE TABLE readings (
  org_id TEXT NOT NULL, id TEXT NOT NULL, tutor_id TEXT NOT NULL, child_id TEXT NOT NULL,
  date TEXT NOT NULL, kind TEXT NOT NULL, lesson INTEGER, cp TEXT, level TEXT NOT NULL,
  rt TEXT, words INTEGER, errors INTEGER, secs INTEGER, wcpm INTEGER, acc REAL, q INTEGER, expr INTEGER,
  removed INTEGER NOT NULL DEFAULT 0, received_at TEXT NOT NULL,
  PRIMARY KEY (org_id, id)
);
CREATE INDEX readings_child ON readings(org_id, child_id);
CREATE TABLE sessions_ (           -- coordinator sign-ins
  token_hash TEXT PRIMARY KEY, org_id TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE attempts (            -- slows down guessing of codes and PINs
  key TEXT PRIMARY KEY, n INTEGER NOT NULL, until TEXT NOT NULL
);
