-- Saved question sets now belong to a game: 'bakbakan' (Bible Bakbakan) or 'quizbee' (Bible Quiz Bee).
ALTER TABLE feud_sets ADD COLUMN game TEXT NOT NULL DEFAULT 'bakbakan';
CREATE INDEX IF NOT EXISTS feud_sets_game ON feud_sets(game, public, hidden, uses);
