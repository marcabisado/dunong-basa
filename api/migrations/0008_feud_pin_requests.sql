-- Bible Bakbakan: "forgot my PIN" requests. Emailed to the Dunong admin and kept here as a backup list.
CREATE TABLE IF NOT EXISTS feud_pin_requests (
  id TEXT PRIMARY KEY,
  code TEXT,
  found_name TEXT,          -- church name on record for that code, if the code exists
  church_name TEXT,
  contact_name TEXT,
  contact TEXT,
  message TEXT,
  created_at INTEGER NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  emailed INTEGER NOT NULL DEFAULT 0,
  ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS feud_pin_requests_created ON feud_pin_requests(done, created_at);
