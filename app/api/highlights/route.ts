// POST /api/highlights — create a text-quote-anchored highlight (§4.2, §4.3).

import { NextResponse } from "next/server";
import { getDocument, insertHighlight } from "@/server/db";
import type { CreateHighlightInput, HighlightColor } from "@/shared/types";

export const runtime = "nodejs";

const COLORS: HighlightColor[] = ["yellow", "terracotta", "blue", "green", "claude"];

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<CreateHighlightInput>;

    if (!body.document_id || !getDocument(body.document_id)) {
      return NextResponse.json({ error: "Unknown document." }, { status: 404 });
    }
    const quote = typeof body.quote === "string" ? body.quote : "";
    if (!quote.trim()) {
      return NextResponse.json({ error: "Nothing selected." }, { status: 400 });
    }
    const color: HighlightColor = COLORS.includes(body.color as HighlightColor)
      ? (body.color as HighlightColor)
      : "yellow";

    const highlight = insertHighlight({
      document_id: body.document_id,
      page: typeof body.page === "number" ? body.page : null,
      quote,
      prefix: typeof body.prefix === "string" ? body.prefix : null,
      suffix: typeof body.suffix === "string" ? body.suffix : null,
      color,
    });
    return NextResponse.json(highlight, { status: 201 });
  } catch (err) {
    console.error("POST /api/highlights failed:", err);
    return NextResponse.json({ error: "Could not save highlight." }, { status: 500 });
  }
}
