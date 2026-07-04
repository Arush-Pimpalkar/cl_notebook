// SQLite schema (CLAUDE.md §4). Inlined as a string so it travels with the
// server bundle rather than being read from disk at runtime.

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS documents (
  id                 TEXT PRIMARY KEY,
  title              TEXT NOT NULL,
  kind               TEXT NOT NULL CHECK (kind IN ('concept','paper','claude_response','pdf')),
  source             TEXT NOT NULL CHECK (source IN ('pdf_file','text')),
  file_id            TEXT,
  content            TEXT,
  content_hash       TEXT NOT NULL,
  page_count         INTEGER,
  storage_path       TEXT,
  parent_document_id TEXT REFERENCES documents(id) ON DELETE CASCADE,
  created_at         TEXT NOT NULL
);

-- Dedup uploads by SHA-256 (§5.1): a document is stored at most once.
CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_hash ON documents(content_hash);

CREATE TABLE IF NOT EXISTS highlights (
  id          TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page        INTEGER,
  quote       TEXT NOT NULL,
  prefix      TEXT,
  suffix      TEXT,
  color       TEXT NOT NULL DEFAULT 'yellow',
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id                TEXT PRIMARY KEY,
  document_id       TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  body              TEXT NOT NULL DEFAULT '',
  highlight_id      TEXT REFERENCES highlights(id) ON DELETE SET NULL,
  kind              TEXT NOT NULL DEFAULT 'typed' CHECK (kind IN ('typed','handwritten')),
  ink_path          TEXT,
  fact_check_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (fact_check_status IN ('pending','supported','contradicted','not_in_document','error')),
  fact_check_quote  TEXT,
  updated_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS threads (
  id           TEXT PRIMARY KEY,
  document_id  TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  anchor_quote TEXT,
  highlight_id TEXT REFERENCES highlights(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id         TEXT PRIMARY KEY,
  thread_id  TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content    TEXT NOT NULL,
  citations  TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_highlights_document ON highlights(document_id);
CREATE INDEX IF NOT EXISTS idx_notes_document      ON notes(document_id);
CREATE INDEX IF NOT EXISTS idx_threads_document    ON threads(document_id);
CREATE INDEX IF NOT EXISTS idx_messages_thread     ON messages(thread_id);
`;
