-- Dunong Laro "Bible Bakbakan" (Family Feud-style game): surveys that a host makes and people answer on their phones.
CREATE TABLE IF NOT EXISTS feud_surveys (
  code TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  title TEXT,
  questions TEXT NOT NULL,   -- JSON array of question strings
  open INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  ip_hash TEXT
);
CREATE TABLE IF NOT EXISTS feud_answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  rid TEXT NOT NULL,         -- random id made by the answering device (lets a person change their answers)
  q INTEGER NOT NULL,
  answer TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feud_answers_code ON feud_answers(code, q);
CREATE INDEX IF NOT EXISTS feud_answers_rid ON feud_answers(code, rid);
CREATE INDEX IF NOT EXISTS feud_surveys_created ON feud_surveys(created_at);
