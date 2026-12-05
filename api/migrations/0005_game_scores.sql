-- Dunong Laro: shared leaderboards for the web games (laro.dunong.org).
CREATE TABLE IF NOT EXISTS game_scores (
  id TEXT PRIMARY KEY,
  game TEXT NOT NULL,
  name TEXT NOT NULL,
  grp TEXT,
  stage INTEGER,
  mode TEXT,
  score INTEGER NOT NULL,
  ts INTEGER NOT NULL,
  ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS game_scores_game_ts ON game_scores(game, ts);
CREATE INDEX IF NOT EXISTS game_scores_game_score ON game_scores(game, score DESC);
