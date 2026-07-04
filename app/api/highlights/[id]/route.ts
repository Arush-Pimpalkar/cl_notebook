// DELETE /api/highlights/:id — remove a highlight and its attached comment.

import { NextResponse } from "next/server";
import { deleteHighlight } from "@/server/db";

export const runtime = "nodejs";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    deleteHighlight(id);
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("DELETE /api/highlights/:id failed:", err);
    return NextResponse.json({ error: "Could not delete highlight." }, { status: 500 });
  }
}
