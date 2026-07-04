// POST /api/ask — select-to-ask, streaming SSE (§6, §5.5).
//   Ephemeral (inline first ask):   { documentId, selectedText, question }
//   Thread follow-up (persisted):   { threadId, question }
// The thread path loads prior turns, streams the answer, and persists both the
// new user message and the assistant reply (with citations).

import { askEvents, type Turn } from "@/server/claude";
import { getDocument, getThread, insertMessage, listMessages } from "@/server/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    documentId?: string;
    selectedText?: string;
    question?: string;
    threadId?: string;
    explain?: boolean;
  };
  const explain = body.explain === true;

  const question = (body.question ?? "").trim();
  if (!question) {
    return Response.json({ error: "Ask a question first." }, { status: 400 });
  }

  let documentId: string;
  let anchorText: string;
  let turns: Turn[];
  let threadId: string | null = null;

  if (body.threadId) {
    const thread = getThread(body.threadId);
    if (!thread) {
      return Response.json({ error: "Unknown thread." }, { status: 404 });
    }
    documentId = thread.document_id;
    anchorText = thread.anchor_quote ?? "";
    const history = listMessages(thread.id).map((m): Turn => ({ role: m.role, text: m.content }));
    turns = [...history, { role: "user", text: question }];
    threadId = thread.id;
    // Persist the new question now; the assistant reply is persisted on completion.
    insertMessage({ thread_id: thread.id, role: "user", content: question });
  } else {
    documentId = body.documentId ?? "";
    if (!documentId || !getDocument(documentId)) {
      return Response.json({ error: "Unknown document." }, { status: 404 });
    }
    anchorText = body.selectedText ?? "";
    turns = [{ role: "user", text: question }];
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: unknown) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      let answer = "";
      const citations: unknown[] = [];
      try {
        for await (const event of askEvents({ documentId, anchorText, turns, explain })) {
          if (event.type === "text") answer += event.text;
          else if (event.type === "citation") citations.push(event.citation);
          send(event);
        }
        if (threadId && answer) {
          insertMessage({ thread_id: threadId, role: "assistant", content: answer, citations });
        }
      } catch (err) {
        console.error("/api/ask stream failed:", err);
        send({ type: "error", message: "Streaming failed." });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
