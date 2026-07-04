// DELETE /api/documents/:id — remove a document and its stored PDF. Highlights,
// notes, threads, and messages cascade via foreign keys.

import { NextResponse } from "next/server";
import fs from "node:fs";
import { deleteDocument } from "@/server/db";

export const runtime = "nodejs";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const doc = deleteDocument(id);
    if (doc?.storage_path && fs.existsSync(doc.storage_path)) {
      fs.rmSync(doc.storage_path, { force: true });
    }
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("DELETE /api/documents/:id failed:", err);
    return NextResponse.json({ error: "Could not delete the document." }, { status: 500 });
  }
}
