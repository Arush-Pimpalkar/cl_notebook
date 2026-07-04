// GET /api/documents/:id/file — stream the stored PDF bytes so react-pdf can
// render the pages client-side. Text documents have no file (404).

import fs from "node:fs";
import { getDocument } from "@/server/db";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const doc = getDocument(id);

  if (!doc || !doc.storage_path || !fs.existsSync(doc.storage_path)) {
    return new Response("Not found", { status: 404 });
  }

  const bytes = fs.readFileSync(doc.storage_path);
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(bytes.length),
      "Content-Disposition": `inline; filename="${encodeURIComponent(doc.title)}.pdf"`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
