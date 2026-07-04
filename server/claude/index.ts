// The single Anthropic boundary (CLAUDE.md §9). Nothing else in the app touches
// the SDK. This module owns model selection, document caching, the Files API
// upload, citations, and streaming. The API key lives only here, server-side.

import fs from "node:fs";
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import type { DocumentRow, FactCheckStatus } from "@/shared/types";
import { getDocument, updateDocumentFileId } from "@/server/db";

// Files API is beta; the header is required on the upload AND every messages
// call that references the file (proven in Milestone 1).
const FILES_BETA = "files-api-2025-04-14";
// Balanced tier — supersedes claude-sonnet-4-6 named in CLAUDE.md §5.
const QA_MODEL = "claude-sonnet-5";
// Cheapest tier for the token-light note fact-check (§5.4, §7).
const FACT_CHECK_MODEL = "claude-haiku-4-5-20251001";
const FIRST_REPLY_MAX_TOKENS = 400; // crisp 2–4 sentence answers (§5.5)

const SYSTEM_PROMPT = [
  "You help a student understand this document. The document is the source of truth.",
  'Answer the question directly in 2–4 sentences. No preamble, no "Great question."',
  "If the document explains the answer, ground your response in it. If the document does",
  "not address the question, say so plainly; if you add outside context, label it as",
  "outside the document.",
  "Match the reading level to a motivated student; define a term only if it's likely unfamiliar.",
].join(" ");

// "Explain simply" toggle (§10.5).
const SYSTEM_PROMPT_SIMPLE =
  SYSTEM_PROMPT +
  " Explain as simply as possible, as if to a curious beginner: short sentences, everyday words, and briefly define any term you must use. Still answer only from the document.";

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("MISSING_API_KEY");
  }
  if (!client) client = new Anthropic();
  return client;
}

/** Ensure a PDF is uploaded to the Files API exactly once; return its file_id. */
async function ensureFileId(doc: DocumentRow): Promise<string> {
  if (doc.file_id) return doc.file_id;
  if (!doc.storage_path || !fs.existsSync(doc.storage_path)) {
    throw new Error("PDF bytes are missing on disk.");
  }
  const uploaded = await getClient().beta.files.upload({
    file: await toFile(fs.createReadStream(doc.storage_path), undefined, {
      type: "application/pdf",
    }),
    betas: [FILES_BETA],
  });
  updateDocumentFileId(doc.id, uploaded.id);
  return uploaded.id;
}

// The cached, citation-enabled document block. Kept identical across calls so
// the cache holds (§5.3); it goes FIRST in the first user message.
async function documentBlock(doc: DocumentRow): Promise<Anthropic.Beta.BetaContentBlockParam> {
  const common = {
    title: doc.title,
    citations: { enabled: true as const },
    cache_control: { type: "ephemeral" as const },
  };
  if (doc.source === "pdf_file") {
    const fileId = await ensureFileId(doc);
    return { type: "document", source: { type: "file", file_id: fileId }, ...common };
  }
  return {
    type: "document",
    source: { type: "text", media_type: "text/plain", data: doc.content ?? "" },
    ...common,
  };
}

function focusText(selectedText: string, question: string): string {
  const passage = selectedText.trim();
  if (!passage) return question;
  return `The student has selected this passage from the document:\n"""\n${passage}\n"""\n\nTheir question: ${question}`;
}

export type AskEvent =
  | { type: "text"; text: string }
  | { type: "citation"; citation: unknown }
  | { type: "done" }
  | { type: "error"; message: string };

export type Turn = { role: "user" | "assistant"; text: string };

/**
 * Stream a grounded answer for a select-to-ask conversation. `turns` is the
 * whole exchange ending with the new user question; the cached document block
 * is placed in the FIRST user message so the cache prefix stays stable across
 * follow-ups (§5.3). Yields text deltas and citations, then done/error.
 */
export async function* askEvents(params: {
  documentId: string;
  anchorText: string;
  turns: Turn[];
  explain?: boolean;
}): AsyncGenerator<AskEvent> {
  const doc = getDocument(params.documentId);
  if (!doc) {
    yield { type: "error", message: "Unknown document." };
    return;
  }
  if (params.turns.length === 0 || params.turns[0].role !== "user") {
    yield { type: "error", message: "No question to answer." };
    return;
  }

  let stream: Awaited<ReturnType<typeof createStream>>;
  try {
    const block = await documentBlock(doc);
    stream = await createStream(
      buildMessages(block, params.anchorText, params.turns),
      params.turns.length,
      params.explain ?? false,
    );
  } catch (err) {
    yield { type: "error", message: friendlyError(err) };
    return;
  }

  try {
    for await (const event of stream) {
      if (event.type === "content_block_delta") {
        if (event.delta.type === "text_delta") {
          yield { type: "text", text: event.delta.text };
        } else if (event.delta.type === "citations_delta") {
          yield { type: "citation", citation: event.delta.citation };
        }
      }
    }
    yield { type: "done" };
  } catch (err) {
    yield { type: "error", message: friendlyError(err) };
  }
}

function buildMessages(
  block: Anthropic.Beta.BetaContentBlockParam,
  anchorText: string,
  turns: Turn[],
): Anthropic.Beta.BetaMessageParam[] {
  const [first, ...rest] = turns;
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: [block, { type: "text", text: focusText(anchorText, first.text) }] },
  ];
  for (const t of rest) messages.push({ role: t.role, content: t.text });
  return messages;
}

function createStream(messages: Anthropic.Beta.BetaMessageParam[], turnCount: number, explain: boolean) {
  return getClient().beta.messages.create({
    model: QA_MODEL,
    // A little more room once the conversation is going (§5.5).
    max_tokens: turnCount > 1 ? 700 : FIRST_REPLY_MAX_TOKENS,
    betas: [FILES_BETA],
    thinking: { type: "disabled" },
    system: explain ? SYSTEM_PROMPT_SIMPLE : SYSTEM_PROMPT,
    stream: true,
    messages,
  });
}

// --- Note fact-check (§5.4) -------------------------------------------------

const FACT_CHECK_SYSTEM = [
  "You fact-check a student's note against the document, which is the source of truth.",
  "On the FIRST line output exactly one token: supported, contradicted, or not_in_document.",
  "  supported = the document supports the note.",
  "  contradicted = the document states something that conflicts with the note.",
  "  not_in_document = the document does not address it.",
  "Output nothing else. The citation feature attaches the relevant passage on its own.",
].join(" ");

function normalizeVerdict(text: string): FactCheckStatus {
  const t = text.trim().toLowerCase();
  if (t.startsWith("support")) return "supported";
  if (t.startsWith("contradict")) return "contradicted";
  if (t.startsWith("not")) return "not_in_document";
  return "not_in_document"; // conservative default when unsure
}

/**
 * Fact-check one note against the (cached) document with Haiku. Citations —
 * not structured output, which 400s with citations (§5.2) — attach the passage.
 */
export async function checkNote(params: {
  documentId: string;
  noteText: string;
}): Promise<{ status: FactCheckStatus; quote: string | null }> {
  const doc = getDocument(params.documentId);
  if (!doc) return { status: "error", quote: null };

  try {
    const block = await documentBlock(doc);
    const res = await getClient().beta.messages.create({
      model: FACT_CHECK_MODEL,
      max_tokens: 60,
      betas: [FILES_BETA],
      thinking: { type: "disabled" },
      system: FACT_CHECK_SYSTEM,
      messages: [{ role: "user", content: [block, { type: "text", text: `Note: ${params.noteText}` }] }],
    });

    let verdict = "";
    let quote: string | null = null;
    for (const b of res.content) {
      if (b.type !== "text") continue;
      if (!verdict) verdict = b.text;
      const cites = (b as { citations?: Array<{ cited_text?: string }> }).citations;
      if (!quote && Array.isArray(cites) && cites.length) quote = cites[0].cited_text ?? null;
    }
    return { status: normalizeVerdict(verdict), quote };
  } catch (err) {
    console.error("checkNote failed:", friendlyError(err));
    return { status: "error", quote: null };
  }
}

function friendlyError(err: unknown): string {
  if (err instanceof Error && err.message === "MISSING_API_KEY") {
    return "The server is missing ANTHROPIC_API_KEY.";
  }
  const status = (err as { status?: number })?.status;
  if (status === 401) return "Claude rejected the API key.";
  if (status === 429) return "Rate limited — try again in a moment.";
  console.error("askEvents failed:", err);
  return "Claude could not answer just now.";
}
