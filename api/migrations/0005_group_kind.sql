-- Group type: 'kids' (children's group) or 'adult' (teens and adults group).
ALTER TABLE groups_ ADD COLUMN kind TEXT DEFAULT 'kids';
