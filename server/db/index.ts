// SQLite connection + data access. Server-only. Uses Node's built-in
// node:sqlite (Node 22+) so there is no native module to compile.
//
// Single-user / local for now (CLAUDE.md §3). When we deploy for multiple
// students this becomes Postgres and every query gets a user-id scope (§8).

import { DatabaseSync } from "node:sqlite";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DB_PATH } from "@/server/paths";
import { SCHEMA_SQL } from "./schema";
import type {
  CreateHighlightInput,
  DocumentRow,
  HighlightRow,
  HighlightWithNote,
  MessageRole,
  MessageRow,
  NoteKind,
  NoteRow,
  ThreadRow,
  ThreadView,
} from "@/shared/types";

// Cache the connection on globalThis so Next's dev HMR doesn't reopen the file
// on every module re-evaluation.
const g = globalThis as unknown as { __clnbDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  if (!g.__clnbDb) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    const db = new DatabaseSync(DB_PATH);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(SCHEMA_SQL);
    migrate(db);
    g.__clnbDb = db;
  }
  return g.__clnbDb;
}

// Additive migrations for DBs created before a column existed (CREATE TABLE
// IF NOT EXISTS won't add columns to an existing table).
function migrate(db: DatabaseSync): void {
  const cols = (db.prepare("PRAGMA table_info(notes)").all() as { name: string }[]).map(
    (c) => c.name,
  );
  if (!cols.includes("kind")) {
    db.exec("ALTER TABLE notes ADD COLUMN kind TEXT NOT NULL DEFAULT 'typed'");
  }
  if (!cols.includes("ink_path")) {
    db.exec("ALTER TABLE notes ADD COLUMN ink_path TEXT");
  }
}

// node:sqlite returns rows as null-prototype objects. React refuses to pass
// those across the Server→Client Component boundary, so every read here is
// normalised to a plain object.
function toPlain<T>(row: unknown): T {
  return { ...(row as Record<string, unknown>) } as T;
}
function toPlainAll<T>(rows: unknown[]): T[] {
  return rows.map((r) => toPlain<T>(r));
}

export function listDocuments(): DocumentRow[] {
  return toPlainAll<DocumentRow>(
    getDb().prepare("SELECT * FROM documents ORDER BY created_at DESC").all(),
  );
}

export function getDocument(id: string): DocumentRow | undefined {
  const row = getDb().prepare("SELECT * FROM documents WHERE id = ?").get(id);
  return row ? toPlain<DocumentRow>(row) : undefined;
}

/** Dedup lookup by SHA-256 of the bytes/text (§5.1). */
export function getDocumentByHash(hash: string): DocumentRow | undefined {
  const row = getDb().prepare("SELECT * FROM documents WHERE content_hash = ?").get(hash);
  return row ? toPlain<DocumentRow>(row) : undefined;
}

// --- Highlights + comments (§4.2, §4.3) ------------------------------------

/** Highlights for a document, each with its comment (note) if one is attached. */
export function listHighlights(documentId: string): HighlightWithNote[] {
  return toPlainAll<HighlightWithNote>(
    getDb()
      .prepare(
        `SELECT h.*, n.body AS comment, n.id AS note_id
           FROM highlights h
           LEFT JOIN notes n ON n.highlight_id = h.id
          WHERE h.document_id = ?
          ORDER BY h.created_at ASC`,
      )
      .all(documentId),
  );
}

export function insertHighlight(input: CreateHighlightInput): HighlightRow {
  const row: HighlightRow = {
    id: crypto.randomUUID(),
    document_id: input.document_id,
    page: input.page,
    quote: input.quote,
    prefix: input.prefix,
    suffix: input.suffix,
    color: input.color,
    created_at: new Date().toISOString(),
  };
  getDb()
    .prepare(
      `INSERT INTO highlights (id, document_id, page, quote, prefix, suffix, color, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      row.id,
      row.document_id,
      row.page,
      row.quote,
      row.prefix,
      row.suffix,
      row.color,
      row.created_at,
    );
  return row;
}

export function deleteHighlight(id: string): void {
  const db = getDb();
  // A comment is a note tied to this highlight; remove it with the highlight
  // rather than leaving it orphaned (schema keeps freestanding notes for §4.3).
  db.prepare("DELETE FROM notes WHERE highlight_id = ?").run(id);
  db.prepare("DELETE FROM highlights WHERE id = ?").run(id);
}

// --- Notes (§4.3). A "comment" is a note attached to a highlight. -----------

export function insertNote(input: {
  document_id: string;
  body: string;
  highlight_id?: string | null;
  kind?: NoteKind;
  ink_path?: string | null;
}): NoteRow {
  const row: NoteRow = {
    id: crypto.randomUUID(),
    document_id: input.document_id,
    body: input.body,
    highlight_id: input.highlight_id ?? null,
    kind: input.kind ?? "typed",
    ink_path: input.ink_path ?? null,
    fact_check_status: "pending",
    fact_check_quote: null,
    updated_at: new Date().toISOString(),
  };
  getDb()
    .prepare(
      `INSERT INTO notes (id, document_id, body, highlight_id, kind, ink_path, fact_check_status, fact_check_quote, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      row.id,
      row.document_id,
      row.body,
      row.highlight_id,
      row.kind,
      row.ink_path,
      row.fact_check_status,
      row.fact_check_quote,
      row.updated_at,
    );
  return row;
}

export function getNote(id: string): NoteRow | undefined {
  const row = getDb().prepare("SELECT * FROM notes WHERE id = ?").get(id);
  return row ? toPlain<NoteRow>(row) : undefined;
}

/** Freestanding notes (not attached to a highlight) — the notes panel (§4.3). */
export function listFreestandingNotes(documentId: string): NoteRow[] {
  return toPlainAll<NoteRow>(
    getDb()
      .prepare("SELECT * FROM notes WHERE document_id = ? AND highlight_id IS NULL ORDER BY rowid ASC")
      .all(documentId),
  );
}

export function updateNote(
  id: string,
  patch: {
    body?: string;
    fact_check_status?: NoteRow["fact_check_status"];
    fact_check_quote?: string | null;
    ink_path?: string | null;
  },
): NoteRow | undefined {
  const existing = getDb()
    .prepare("SELECT * FROM notes WHERE id = ?")
    .get(id) as unknown as NoteRow | undefined;
  if (!existing) return undefined;
  const next: NoteRow = {
    ...existing,
    body: patch.body ?? existing.body,
    fact_check_status: patch.fact_check_status ?? existing.fact_check_status,
    fact_check_quote:
      patch.fact_check_quote !== undefined ? patch.fact_check_quote : existing.fact_check_quote,
    ink_path: patch.ink_path !== undefined ? patch.ink_path : existing.ink_path,
    updated_at: new Date().toISOString(),
  };
  getDb()
    .prepare(
      `UPDATE notes SET body = ?, fact_check_status = ?, fact_check_quote = ?, ink_path = ?, updated_at = ? WHERE id = ?`,
    )
    .run(next.body, next.fact_check_status, next.fact_check_quote, next.ink_path, next.updated_at, id);
  return next;
}

export function deleteNote(id: string): void {
  const note = getNote(id);
  if (note?.ink_path) {
    try {
      fs.rmSync(note.ink_path, { force: true });
    } catch {
      /* best-effort */
    }
  }
  getDb().prepare("DELETE FROM notes WHERE id = ?").run(id);
}

// --- Threads + messages (§4.4, §4.5) ---------------------------------------

export function insertThread(input: {
  document_id: string;
  anchor_quote?: string | null;
  highlight_id?: string | null;
}): ThreadRow {
  const row: ThreadRow = {
    id: crypto.randomUUID(),
    document_id: input.document_id,
    anchor_quote: input.anchor_quote ?? null,
    highlight_id: input.highlight_id ?? null,
    created_at: new Date().toISOString(),
  };
  getDb()
    .prepare(`INSERT INTO threads (id, document_id, anchor_quote, highlight_id, created_at) VALUES (?, ?, ?, ?, ?)`)
    .run(row.id, row.document_id, row.anchor_quote, row.highlight_id, row.created_at);
  return row;
}

export function getThread(id: string): ThreadRow | undefined {
  const row = getDb().prepare("SELECT * FROM threads WHERE id = ?").get(id);
  return row ? toPlain<ThreadRow>(row) : undefined;
}

export function insertMessage(input: {
  thread_id: string;
  role: MessageRole;
  content: string;
  citations?: unknown[] | null;
}): MessageRow {
  const row: MessageRow = {
    id: crypto.randomUUID(),
    thread_id: input.thread_id,
    role: input.role,
    content: input.content,
    citations: input.citations && input.citations.length ? JSON.stringify(input.citations) : null,
    created_at: new Date().toISOString(),
  };
  getDb()
    .prepare(`INSERT INTO messages (id, thread_id, role, content, citations, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(row.id, row.thread_id, row.role, row.content, row.citations, row.created_at);
  return row;
}

// rowid keeps insertion order even when timestamps collide within a thread.
export function listMessages(threadId: string): MessageRow[] {
  return toPlainAll<MessageRow>(
    getDb().prepare("SELECT * FROM messages WHERE thread_id = ? ORDER BY rowid ASC").all(threadId),
  );
}

export function listThreadsWithMessages(documentId: string): ThreadView[] {
  const threads = toPlainAll<ThreadRow>(
    getDb().prepare("SELECT * FROM threads WHERE document_id = ? ORDER BY rowid DESC").all(documentId),
  );
  return threads.map((t) => ({
    ...t,
    messages: listMessages(t.id).map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      citations: m.citations ? safeParse(m.citations) : [],
    })),
  }));
}

function safeParse(json: string): unknown[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Store the Anthropic Files API id after a PDF is uploaded once (§5.1). */
export function updateDocumentFileId(id: string, fileId: string): void {
  getDb().prepare("UPDATE documents SET file_id = ? WHERE id = ?").run(fileId, id);
}

/**
 * Delete a document and everything under it (highlights, notes, threads,
 * messages cascade via FK). Returns the deleted row so callers can clean up the
 * stored PDF file.
 */
export function deleteDocument(id: string): DocumentRow | undefined {
  const doc = getDocument(id);
  if (!doc) return undefined;
  getDb().prepare("DELETE FROM documents WHERE id = ?").run(id);
  return doc;
}

export function insertDocument(row: DocumentRow): DocumentRow {
  getDb()
    .prepare(
      `INSERT INTO documents
         (id, title, kind, source, file_id, content, content_hash,
          page_count, storage_path, parent_document_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      row.id,
      row.title,
      row.kind,
      row.source,
      row.file_id,
      row.content,
      row.content_hash,
      row.page_count,
      row.storage_path,
      row.parent_document_id,
      row.created_at,
    );
  return row;
}
