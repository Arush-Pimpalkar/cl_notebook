// POST /api/threads — promote an inline Ask exchange into a persisted thread.
// Body: { documentId, anchorQuote?, highlightId?, messages: [{ role, content, citations? }] }

import { NextResponse } from "next/server";
import { getDocument, insertMessage, insertThread } from "@/server/db";
import type { MessageRole } from "@/shared/types";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      documentId?: string;
      anchorQuote?: string | null;
      highlightId?: string | null;
      messages?: { role?: string; content?: string; citations?: unknown[] }[];
    };

    if (!body.documentId || !getDocument(body.documentId)) {
      return NextResponse.json({ error: "Unknown document." }, { status: 404 });
    }

    const thread = insertThread({
      document_id: body.documentId,
      anchor_quote: body.anchorQuote ?? null,
      highlight_id: body.highlightId ?? null,
    });

    const messages = (body.messages ?? [])
      .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) =>
        insertMessage({
          thread_id: thread.id,
          role: m.role as MessageRole,
          content: m.content as string,
          citations: m.citations ?? null,
        }),
      );

    return NextResponse.json({ ...thread, messages }, { status: 201 });
  } catch (err) {
    console.error("POST /api/threads failed:", err);
    return NextResponse.json({ error: "Could not create thread." }, { status: 500 });
  }
}
