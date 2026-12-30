CREATE TABLE line_status (line TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('running', 'delayed', 'stopped')), updated_at INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, owner TEXT NOT NULL, line TEXT NOT NULL, kind TEXT NOT NULL, note TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'answered')), created_at INTEGER NOT NULL
);
