-- Dunong Laro accounts can be a church/group or an individual; and each account remembers which questions it already played
-- (per game), so the random pickers choose fresh questions first.
ALTER TABLE feud_churches ADD COLUMN kind TEXT NOT NULL DEFAULT 'church';  -- church | person
CREATE TABLE IF NOT EXISTS feud_played (
  church_id TEXT NOT NULL,
  game TEXT NOT NULL,          -- bakbakan | quizbee
  k TEXT NOT NULL,             -- question key: 'p:<pack>:<n>' for ready-made questions, 't:<normalized text>' for others
  at INTEGER NOT NULL,         -- last time it was played
  PRIMARY KEY (church_id, game, k)
);
CREATE INDEX IF NOT EXISTS feud_played_at ON feud_played(church_id, game, at);
