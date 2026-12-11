-- Dunong Laro "Bible Bakbakan": each church saves its own question sets online (church code + PIN, no email),
-- and can share a set in the public library for other churches.
CREATE TABLE IF NOT EXISTS feud_churches (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  ip_hash TEXT
);
CREATE TABLE IF NOT EXISTS feud_sessions (
  token_hash TEXT PRIMARY KEY,
  church_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS feud_sets (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL,
  name TEXT NOT NULL,
  data TEXT NOT NULL,          -- JSON array of rounds: {q, answers:[{t,p}], mult}
  rounds INTEGER NOT NULL,
  lang TEXT,                   -- en | tl | mix
  public INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,   -- hidden from the library by the Dunong admin or by reports
  reports INTEGER NOT NULL DEFAULT 0,
  uses INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feud_sets_church ON feud_sets(church_id, updated_at);
CREATE INDEX IF NOT EXISTS feud_sets_public ON feud_sets(public, hidden, uses);
CREATE INDEX IF NOT EXISTS feud_sessions_church ON feud_sessions(church_id);
