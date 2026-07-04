// POST /api/documents — accept a PDF (multipart) or pasted text (JSON), dedup
// by SHA-256, store locally, return the document row. No AI (Milestone 2, §6).

import { NextResponse, type NextRequest } from "next/server";
import {
  createPdfDocument,
  createTextDocument,
  MAX_PDF_BYTES,
  type TextKind,
} from "@/server/documents";

// node:sqlite + fs — must run on the Node runtime, not the Edge runtime.
export const runtime = "nodejs";

const TEXT_KINDS: TextKind[] = ["concept", "paper", "claude_response"];

export async function POST(req: NextRequest) {
  const contentType = req.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");

      if (!(file instanceof File)) {
        return NextResponse.json({ error: "No file provided." }, { status: 400 });
      }
      if (file.type && file.type !== "application/pdf") {
        return NextResponse.json(
          { error: "Only PDF files are supported." },
          { status: 415 },
        );
      }
      if (file.size > MAX_PDF_BYTES) {
        return NextResponse.json(
          { error: "That PDF is over the 32 MB limit." },
          { status: 413 },
        );
      }

      const bytes = Buffer.from(await file.arrayBuffer());
      const title = form.get("title");
      const doc = createPdfDocument({
        bytes,
        filename: file.name,
        title: typeof title === "string" ? title : undefined,
      });
      return NextResponse.json(doc, { status: 201 });
    }

    // Otherwise: pasted text as JSON.
    const body = (await req.json()) as {
      content?: unknown;
      kind?: unknown;
      title?: unknown;
    };
    const content = typeof body.content === "string" ? body.content : "";
    if (!content.trim()) {
      return NextResponse.json({ error: "Paste some text first." }, { status: 400 });
    }
    const kind: TextKind = TEXT_KINDS.includes(body.kind as TextKind)
      ? (body.kind as TextKind)
      : "concept";

    const doc = createTextDocument({
      content,
      kind,
      title: typeof body.title === "string" ? body.title : undefined,
    });
    return NextResponse.json(doc, { status: 201 });
  } catch (err) {
    console.error("POST /api/documents failed:", err);
    return NextResponse.json(
      { error: "Could not save the document." },
      { status: 500 },
    );
  }
}
