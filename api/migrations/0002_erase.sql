-- Children whose records a coordinator deleted. Only the random app ID is kept (no name),
-- so a tutor's phone cannot send them back, and the phone is told to remove them too.
CREATE TABLE erased (
  org_id TEXT NOT NULL, child_id TEXT NOT NULL, erased_at TEXT NOT NULL,
  PRIMARY KEY (org_id, child_id)
);
CREATE INDEX readings_date ON readings(org_id, date);
ALTER TABLE children ADD COLUMN created_at TEXT;
UPDATE children SET created_at = updated_at WHERE created_at IS NULL;
