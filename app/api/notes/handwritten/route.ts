// POST /api/notes/handwritten — a note whose text was recognized ON-DEVICE
// (Apple PKStrokeRecognizer, no cloud). We just persist { text, ink image } and
// run the same Claude fact-check as a typed note. Body:
//   { document_id, text, inkPngBase64? }

import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { INK_DIR } from "@/server/paths";
import { checkNote } from "@/server/claude";
import { getDocument, insertNote, updateNote } from "@/server/db";
import type { FactCheckStatus } from "@/shared/types";

export const runtime = "nodejs";

const MIN_LENGTH = 15; // skip fact-check for trivially short notes (§5.4)

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      document_id?: string;
      text?: string;
      inkPngBase64?: string;
    };

    if (!body.document_id || !getDocument(body.document_id)) {
      return NextResponse.json({ error: "Unknown document." }, { status: 404 });
    }
    const text = typeof body.text === "string" ? body.text.trim() : "";

    // Create the note (recognition already happened on-device).
    const note = insertNote({ document_id: body.document_id, body: text, kind: "handwritten" });

    // Store the ink image (named by note id) if one was captured.
    let ink_path: string | null = null;
    if (typeof body.inkPngBase64 === "string" && body.inkPngBase64.length > 0) {
      const b64 = body.inkPngBase64.replace(/^data:image\/png;base64,/, "");
      fs.mkdirSync(INK_DIR, { recursive: true });
      ink_path = path.join(INK_DIR, `${note.id}.png`);
      fs.writeFileSync(ink_path, Buffer.from(b64, "base64"));
    }

    // Fact-check the recognized text against the document (Claude, reused).
    let fact_check_status: FactCheckStatus = "pending";
    let fact_check_quote: string | null = null;
    if (text.length >= MIN_LENGTH) {
      const r = await checkNote({ documentId: body.document_id, noteText: text });
      fact_check_status = r.status;
      fact_check_quote = r.quote;
    }

    const updated = updateNote(note.id, { ink_path, fact_check_status, fact_check_quote });
    return NextResponse.json(updated ?? note, { status: 201 });
  } catch (err) {
    console.error("POST /api/notes/handwritten failed:", err);
    return NextResponse.json({ error: "Could not save the note." }, { status: 500 });
  }
}
