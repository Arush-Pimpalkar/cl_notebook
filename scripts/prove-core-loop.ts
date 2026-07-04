/**
 * Milestone 1 — prove the core loop (CLAUDE.md §10.1), no UI.
 *
 * Upload one PDF via the Files API -> reference it by file_id with the document
 * block cached and citations enabled -> ask a question -> confirm cited_text
 * points at a real passage, and that a second question re-reads the cache.
 *
 * Run:  npm run prove -- <path/to/file.pdf> ["your question"]
 */
import "dotenv/config";
import fs from "node:fs";
import Anthropic, { toFile } from "@anthropic-ai/sdk";

// Files API is still beta; the header is required on BOTH the upload and every
// messages call that references the file (verified against current docs).
const FILES_BETA = "files-api-2025-04-14";

// Current balanced tier — supersedes claude-sonnet-4-6 named in CLAUDE.md §5.
const QA_MODEL = "claude-sonnet-5";

const SYSTEM_PROMPT = [
  "You help a student understand this document. The document is the source of truth.",
  "Answer the question directly in 2-4 sentences. No preamble.",
  "If the document explains the answer, ground your response in it. If the document",
  "does not address the question, say so plainly; if you add outside context, label",
  "it as outside the document.",
].join(" ");

async function main() {
  const pdfPath = process.argv[2];
  if (!pdfPath) {
    console.error('Usage: npm run prove -- <path/to/file.pdf> ["question"]');
    process.exit(1);
  }
  if (!fs.existsSync(pdfPath)) {
    console.error(`File not found: ${pdfPath}`);
    process.exit(1);
  }

  const question1 =
    process.argv[3] ?? "What is the main contribution or purpose of this document?";
  const question2 = "Summarize the key points of this document.";

  // Reads ANTHROPIC_API_KEY from .env, or an `ant auth login` profile if set.
  const client = new Anthropic();

  // 1) Upload the PDF once. The returned id is reused on every question.
  console.log(`\n[1/3] Uploading ${pdfPath} ...`);
  const uploaded = await client.beta.files.upload({
    file: await toFile(fs.createReadStream(pdfPath), undefined, {
      type: "application/pdf",
    }),
    betas: [FILES_BETA],
  });
  console.log(`      file_id = ${uploaded.id}  (${uploaded.size_bytes} bytes)`);

  // 2) First question: document cached + citations enabled.
  console.log(`\n[2/3] Q1: ${question1}`);
  render(await ask(client, uploaded.id, question1));

  // 3) Second question: identical cached document prefix -> should read cache.
  console.log(`\n[3/3] Q2 (proves cache reuse): ${question2}`);
  const r2 = await ask(client, uploaded.id, question2);
  render(r2);

  const cacheRead = r2.usage.cache_read_input_tokens ?? 0;
  const hit = cacheRead > 0;
  console.log(
    `\n${hit ? "✅" : "⚠️ "} Cache reuse on Q2: cache_read_input_tokens = ${cacheRead}` +
      (hit ? "" : " (0 — cache may have expired, or the doc is below the cache minimum)"),
  );
  console.log(
    `\nDone. Reuse file_id ${uploaded.id} for every future call on this document.\n`,
  );
}

function ask(client: Anthropic, fileId: string, question: string) {
  return client.beta.messages.create({
    model: QA_MODEL,
    max_tokens: 1024,
    betas: [FILES_BETA],
    thinking: { type: "disabled" }, // crisp first reply; tune later (CLAUDE.md §5.5)
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          // Stable + large document FIRST, cached. Any byte change here breaks the cache.
          {
            type: "document",
            source: { type: "file", file_id: fileId },
            citations: { enabled: true },
            cache_control: { type: "ephemeral" },
          },
          // Volatile question comes AFTER the cache breakpoint.
          { type: "text", text: question },
        ],
      },
    ],
  });
}

function render(response: Anthropic.Beta.Messages.BetaMessage) {
  console.log("      -- answer --");
  for (const block of response.content) {
    if (block.type !== "text") continue;
    console.log("      " + block.text.replace(/\n/g, "\n      "));
    const citations = (block as { citations?: unknown[] }).citations;
    if (Array.isArray(citations)) {
      for (const c of citations as Array<Record<string, any>>) {
        console.log(`        -> cite ${locate(c)}: "${truncate(c.cited_text)}"`);
      }
    }
  }
  const u = response.usage;
  console.log(
    `      -- usage: input=${u.input_tokens} cache_write=${u.cache_creation_input_tokens ?? 0} ` +
      `cache_read=${u.cache_read_input_tokens ?? 0} output=${u.output_tokens} --`,
  );
}

function locate(c: Record<string, any>): string {
  if (c.type === "page_location") return `p.${c.start_page_number}`;
  if (c.type === "char_location") return `chars ${c.start_char_index}-${c.end_char_index}`;
  return c.type ?? "?";
}

function truncate(s: string, n = 90): string {
  const one = (s ?? "").replace(/\s+/g, " ").trim();
  return one.length > n ? one.slice(0, n) + "..." : one;
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error("\nFailed:", msg);
  process.exit(1);
});
