// PATCH /api/notes/:id — edit a note's body. DELETE /api/notes/:id — remove it.
// (Fact-check status updates land in Milestone 4.)

import { NextResponse } from "next/server";
import { deleteNote, updateNote } from "@/server/db";

export const runtime = "nodejs";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const body = (await req.json()) as { body?: string };
    if (typeof body.body !== "string") {
      return NextResponse.json({ error: "Missing note body." }, { status: 400 });
    }
    const note = updateNote(id, { body: body.body });
    if (!note) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }
    return NextResponse.json(note);
  } catch (err) {
    console.error("PATCH /api/notes/:id failed:", err);
    return NextResponse.json({ error: "Could not update note." }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    deleteNote(id);
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("DELETE /api/notes/:id failed:", err);
    return NextResponse.json({ error: "Could not delete note." }, { status: 500 });
  }
}
