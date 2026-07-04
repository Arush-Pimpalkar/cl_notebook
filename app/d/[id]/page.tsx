import { notFound } from "next/navigation";
import {
  getDocument,
  listFreestandingNotes,
  listHighlights,
  listThreadsWithMessages,
} from "@/server/db";
import ReaderWorkspace from "@/components/reader/ReaderWorkspace";

// Reads the DB per request.
export const dynamic = "force-dynamic";

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const doc = getDocument(id);
  if (!doc) notFound();

  const highlights = listHighlights(doc.id);
  const threads = listThreadsWithMessages(doc.id);
  const notes = listFreestandingNotes(doc.id);

  return (
    <ReaderWorkspace
      document={doc}
      initialHighlights={highlights}
      initialThreads={threads}
      initialNotes={notes}
    />
  );
}
