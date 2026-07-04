// POST /api/notes — create a note. With a highlight_id it's a "comment" on a
// highlight; without one it's a freestanding note (§4.3). No fact-check yet.

import { NextResponse } from "next/server";
import { getDocument, insertNote } from "@/server/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      document_id?: string;
      body?: string;
      highlight_id?: string | null;
    };

    if (!body.document_id || !getDocument(body.document_id)) {
      return NextResponse.json({ error: "Unknown document." }, { status: 404 });
    }
    // Comments (highlight_id) carry text; a freestanding note may start empty
    // and get filled in via PATCH (the notes panel autosaves as you type).
    const text = typeof body.body === "string" ? body.body : "";
    if (body.highlight_id && !text.trim()) {
      return NextResponse.json({ error: "Note is empty." }, { status: 400 });
    }

    const note = insertNote({
      document_id: body.document_id,
      body: text,
      highlight_id: body.highlight_id ?? null,
    });
    return NextResponse.json(note, { status: 201 });
  } catch (err) {
    console.error("POST /api/notes failed:", err);
    return NextResponse.json({ error: "Could not save note." }, { status: 500 });
  }
}
