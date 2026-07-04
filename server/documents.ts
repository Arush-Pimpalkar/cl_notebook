// Document ingest (CLAUDE.md §5.1, §6). Server-only. Computes the SHA-256 of
// the bytes/text, dedups against existing rows, stores PDF bytes locally, and
// inserts the document row. No AI here — the Files API upload happens later
// (Milestone 3); for now a PDF is stored on disk so react-pdf can render it.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { DocumentKind, DocumentRow } from "@/shared/types";
import { UPLOAD_DIR } from "@/server/paths";
import { getDocumentByHash, insertDocument } from "./db";

/** Hard limit from §6 — enforced before we ever store or (later) upload. */
export const MAX_PDF_BYTES = 32 * 1024 * 1024;

export type TextKind = Exclude<DocumentKind, "pdf">;

function sha256(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/** First non-empty line, trimmed to a sensible title length. */
function deriveTitle(content: string, fallback: string): string {
  const firstLine = content
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .find((l) => l.length > 0);
  if (!firstLine) return fallback;
  return firstLine.length > 90 ? `${firstLine.slice(0, 87)}…` : firstLine;
}

function stripExtension(name: string | undefined): string | undefined {
  if (!name) return undefined;
  return name.replace(/\.[^.]+$/, "").trim() || undefined;
}

export function createTextDocument(input: {
  title?: string;
  kind: TextKind;
  content: string;
}): DocumentRow {
  const content = input.content.trim();
  const hash = sha256(content);

  const existing = getDocumentByHash(hash);
  if (existing) return existing;

  const row: DocumentRow = {
    id: crypto.randomUUID(),
    title: input.title?.trim() || deriveTitle(content, "Untitled note"),
    kind: input.kind,
    source: "text",
    file_id: null,
    content,
    content_hash: hash,
    page_count: null,
    storage_path: null,
    parent_document_id: null,
    created_at: new Date().toISOString(),
  };
  return insertDocument(row);
}

export function createPdfDocument(input: {
  title?: string;
  bytes: Buffer;
  filename?: string;
}): DocumentRow {
  const hash = sha256(input.bytes);

  const existing = getDocumentByHash(hash);
  if (existing) return existing;

  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const storagePath = path.join(UPLOAD_DIR, `${hash}.pdf`);
  fs.writeFileSync(storagePath, input.bytes);

  const row: DocumentRow = {
    id: crypto.randomUUID(),
    title:
      input.title?.trim() || stripExtension(input.filename) || "Untitled PDF",
    kind: "pdf",
    source: "pdf_file",
    file_id: null,
    content: null,
    content_hash: hash,
    page_count: null, // filled in from react-pdf on load (Milestone 3 for §6 validation)
    storage_path: storagePath,
    parent_document_id: null,
    created_at: new Date().toISOString(),
  };
  return insertDocument(row);
}
