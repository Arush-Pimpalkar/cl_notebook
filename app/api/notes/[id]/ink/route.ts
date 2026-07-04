// GET /api/notes/:id/ink — the handwritten note's ink image (PNG).

import fs from "node:fs";
import { getNote } from "@/server/db";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const note = getNote(id);
  if (!note?.ink_path || !fs.existsSync(note.ink_path)) {
    return new Response("Not found", { status: 404 });
  }
  const bytes = fs.readFileSync(note.ink_path);
  return new Response(bytes, {
    status: 200,
    headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600" },
  });
}
