// POST /api/notes/:id/check — fact-check a note against the document (§5.4).
// Debounced from the client; skips trivially short notes. Haiku, cached doc,
// citations. Returns { status, quote } and persists it on the note.

import { NextResponse } from "next/server";
import { checkNote } from "@/server/claude";
import { getNote, updateNote } from "@/server/db";

export const runtime = "nodejs";

const MIN_LENGTH = 15; // skip trivially short notes (§5.4)

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const note = getNote(id);
  if (!note) {
    return NextResponse.json({ error: "Note not found." }, { status: 404 });
  }

  const body = (await req.json().catch(() => ({}))) as { noteText?: string };
  const noteText = (body.noteText ?? note.body ?? "").trim();

  if (noteText.length < MIN_LENGTH) {
    updateNote(id, { fact_check_status: "pending", fact_check_quote: null });
    return NextResponse.json({ status: "pending", quote: null });
  }

  const { status, quote } = await checkNote({ documentId: note.document_id, noteText });
  updateNote(id, { fact_check_status: status, fact_check_quote: quote });
  return NextResponse.json({ status, quote });
}
