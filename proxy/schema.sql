CREATE TABLE IF NOT EXISTS queue (
  update_id INTEGER PRIMARY KEY,
  body TEXT NOT NULL,
  q TEXT,
  tries INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  last_reply TEXT,
  first_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
