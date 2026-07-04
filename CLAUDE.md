# CLAUDE.md

Project instructions for Claude Code. Read this fully before writing or changing code. When something here conflicts with a request in chat, ask before deviating.

---

## 1. What we are building

A learning app, powered by Claude, that helps a learner understand a **document** in depth. A "document" is any one of:

- a **concept** (plain text / markdown),
- a **paper** (usually a PDF),
- a **Claude response** (pasted text), or
- any **PDF** the learner uploads.

The learner opens a document on the left, reads it, highlights and comments on it, asks Claude questions about selected passages, and takes notes that are fact-checked live against the document. The document is always the source of truth.

**Audience: students.** Optimize for a calm, uncluttered, low-friction reading experience. No jargon in the UI. Everything the learner creates (highlights, comments, notes, chats) is saved automatically and reloads on return.

**Non-goals (do not build these unless asked):** multi-document RAG across a corpus, a vector database, a custom OCR pipeline, social/sharing features, or a payment system. Claude reads PDFs natively, so we do **not** need OCR, chunking, or embeddings for reasonably sized documents.

---

## 2. Core features and acceptance criteria

### Feature 1 — Select-to-ask
- Selecting text in the document opens a **small inline dialogue** anchored near the selection.
- The learner types a question; Claude answers in the box.
- **The first response must be crisp and short** — target 2–4 sentences, directly answering the question. No preamble, no "Great question."
- **If the answer is explained in the document, surface the supporting passage** from the document (this comes from the citations feature — see §5.2 — so the quote is guaranteed to be a real passage, not invented).
- The box has an **"Open chat" button** that promotes the exchange into a full thread panel where the learner can go back and forth. The document stays in context for the whole thread.
- The selected text is passed as context on every message in that thread.

### Feature 2 — Document as the single source of truth
- Every Claude call (select-to-ask, full chat, note fact-check) includes the document as context.
- The document is uploaded **once** and reused across all calls via the Files API + prompt caching (see §5.1 and §5.3). Never re-send the raw document per request when it can be referenced by `file_id` and read from cache.
- Claude must answer **from the document**. The system prompt instructs it to say plainly when the document does not cover something, rather than filling gaps from general knowledge. When it does use outside knowledge, it must label it as such.

### Feature 3 — PDF understanding (text, diagrams, equations)
- Uploading a PDF must let Claude understand its **text, diagrams, tables, and equations**. Claude treats each PDF page as both an image and a text layer, so layout and figures are understood natively — enable citations to unlock full visual understanding (see §5.2).
- Respect the hard limits (see §6): **100 pages per document**, **32 MB per request payload**. For larger PDFs, split by section and treat each split as a linked sub-document.

### Feature 4 — Live, token-cheap note fact-checking
- The learner writes notes in the app. As they write, each note is checked against the document.
- **Route this to the cheapest model (Haiku 4.5)** and keep it token-light (see §5.4 and §7).
- **Debounce**: only check on pause (~800 ms idle) or on blur — never per keystroke.
- Result is a compact verdict: `supported` / `contradicted` / `not_in_document`, plus the relevant document passage when one exists. Show it as a small, non-alarming indicator next to the note (e.g. a check, a warning, a neutral dot) with the passage on hover/expand.

### Interface
- **Two-pane layout**: document on the **left**, work panel (notes + open chat threads) on the **right**. On narrow screens the right panel becomes a slide-over.
- On text selection, show a popover with actions: **Highlight**, **Comment**, **Ask Claude**.
- Highlights persist and re-render on reload, anchored to text (see §4.3), not pixel coordinates.
- Everything auto-saves. No explicit "save" button.

---

## 3. Tech stack

Use this unless there's a strong reason to change (ask first):

- **Frontend:** React + TypeScript, Vite (or Next.js if we want one repo for front + back).
- **PDF rendering:** `react-pdf` / `pdf.js`, using its **text layer** so selection, highlighting, and anchoring work.
- **Backend:** Node + TypeScript (Next API routes or a small Express/Fastify server). The backend is the **only** place the Anthropic API key exists.
- **Claude SDK:** `@anthropic-ai/sdk`.
- **Database:** SQLite for local/single-user; Postgres (or Supabase for bundled auth + storage) if deployed for multiple students.
- **Styling:** Tailwind. Keep it clean and readable; large comfortable type; generous spacing.

Directory sketch:
```
/app or /src        # React frontend
/server             # backend proxy + Claude calls
/server/claude      # all Anthropic SDK usage lives here (single boundary)
/db                 # schema + migrations
/shared             # shared TypeScript types (Document, Highlight, Note, Thread, Message)
```

---

## 4. Data model

Persist everything. Suggested tables (adapt names to the ORM/driver chosen):

### 4.1 documents
- `id`
- `title`
- `kind` — `concept | paper | claude_response | pdf`
- `source` — `pdf_file | text`
- `file_id` — Anthropic Files API id (for PDFs)
- `content` — raw text (for non-PDF documents)
- `content_hash` — SHA-256 of the bytes, used for upload dedup (§5.1)
- `page_count` — for PDFs
- `parent_document_id` — nullable; set for splits of a >100-page PDF
- `created_at`

### 4.2 highlights
- `id`, `document_id`, `page` (nullable for text docs)
- `quote` — the exact selected text
- `prefix`, `suffix` — a few words of surrounding context, for robust anchoring
- `color`
- `created_at`

### 4.3 notes
- `id`, `document_id`
- `body`
- `highlight_id` — nullable; a note may be attached to a highlight or freestanding
- `fact_check_status` — `pending | supported | contradicted | not_in_document | error`
- `fact_check_quote` — the document passage that supports/contradicts, if any
- `updated_at`

### 4.4 threads
- `id`, `document_id`
- `anchor_quote` — the selected text the thread started from (nullable for whole-doc chats)
- `highlight_id` — nullable
- `created_at`

### 4.5 messages
- `id`, `thread_id`, `role` (`user | assistant`)
- `content` — text
- `citations` — JSON array of `{ cited_text, location }` returned by Claude
- `created_at`

**Anchoring (important):** store highlights/threads as a **text-quote anchor** (`quote` + short `prefix`/`suffix` + `page`), following the W3C Web Annotation model. Do **not** store raw pixel/offset coordinates alone — they break on re-render and zoom. On load, re-find the quote in the rendered text layer using the prefix/suffix to disambiguate repeats.

---

## 5. Claude integration — the important part

All Anthropic calls go through `/server/claude`. The frontend never sees the API key and never calls Anthropic directly.

### Models (current IDs)
- **Questions, select-to-ask, full chat →** `claude-sonnet-4-6` (balanced, 1M context).
- **Note fact-checking →** `claude-haiku-4-5-20251001` (cheapest, fast).
- **Optional escalation** for genuinely hard follow-ups → `claude-opus-4-8`. Do not use Opus by default.

Rough rates (per million tokens, verify against current pricing): Sonnet 4.6 ≈ $3 in / $15 out, Haiku 4.5 ≈ $1 in / $5 out, Opus 4.8 ≈ $5 in / $25 out. Output is ~5× input across the board, so keep responses short.

### 5.1 Files API — upload the PDF once, reuse forever
- On PDF upload: compute SHA-256, check `documents.content_hash`. If we've seen it, reuse the stored `file_id`. Otherwise upload via the Files API and store the returned `file_id`.
- Reference the PDF in message calls by `file_id` (via a `document` block with a `file` source). This keeps request payloads small and avoids re-uploading on every question.
- The Files API uses a beta header (e.g. `files-api-2025-04-14`) — confirm the current header in the docs before wiring it.

### 5.2 Citations — this is how we "quote the document"
- Set `"citations": { "enabled": true }` on the document block in every Q&A and note-check call.
- Claude returns `cited_text` pointing at the exact supporting passage, with a valid pointer into the provided document (it cannot fabricate a citation). **`cited_text` does not count toward output tokens**, so grounding is effectively free on the output side.
- Plain-text documents are auto-chunked into **sentences**, giving sentence-level citations — ideal for concepts and pasted Claude responses. PDFs give page-anchored citations.
- **Constraint:** citations **cannot be combined with structured outputs** (strict JSON schema) — that returns a 400. So for the note-checker (§5.4), do **not** use structured-output mode; use citations + a tightly prompted compact text format and parse it.
- **Constraint:** citations must be enabled on **all or none** of the documents in a single request.
- Render citations in the UI as the quoted passage (feature 1) and let the learner click to jump to that spot in the document.

### 5.3 Prompt caching — this is what makes "document everywhere" affordable
- Put `"cache_control": { "type": "ephemeral" }` on the top-level **document** content block so the document is cached and re-read cheaply. **A cache hit costs ~10% of the base input price.**
- Citations and prompt caching work together: cache the source document blocks; the citation blocks themselves aren't cached, which is fine.
- **TTL:** the default ephemeral cache is short (~5 minutes). For an active reading session that's usually enough, but if a learner idles, the next call re-warms the cache (a normal input charge, then cheap again). A longer 1-hour cache-write option exists at a higher write price — only use it if profiling shows lots of idle gaps in real sessions.
- Net effect: the learner pays close to full price for the document **once per warm window**, then pennies per follow-up.

### 5.4 Note fact-checking call (keep it tiny)
- Model: Haiku 4.5. Document referenced by cached `file_id` / cached text block, citations enabled.
- Input: just the **note text** (the document is already cached — don't resend it).
- System prompt: return a one-word verdict on the first line (`supported` / `contradicted` / `not_in_document`) and nothing else except letting the citation feature attach the relevant passage. Keep `max_tokens` small (e.g. 60).
- Parse the first token for the verdict; take `cited_text` (if any) as `fact_check_quote`.
- Debounce (§2, feature 4). Consider skipping the check for notes under ~15 characters.

### 5.5 Select-to-ask / chat call
- Model: Sonnet 4.6, streaming (SSE to the client), citations enabled, document cached.
- System prompt essentials:
  - "You help a student understand this document. The document is the source of truth."
  - "Answer the question directly in 2–4 sentences. No preamble."
  - "If the document explains the answer, ground your response in it. If the document does not address the question, say so plainly; if you add outside context, label it as outside the document."
  - "Match the reading level to a motivated student; define a term only if it's likely unfamiliar."
- Message content: the **selected text** (as the focus) + the learner's question. For a thread, send prior messages as history so the back-and-forth has memory; the document stays cached throughout.
- Keep `max_tokens` modest for the first reply; allow longer only in an expanded thread.

---

## 6. API endpoints (backend)

- `POST /api/documents` — accept a PDF or text; dedup by hash; upload to Files API if PDF; store row; return document.
- `GET /api/documents/:id` — document + its highlights, notes, threads.
- `POST /api/ask` — `{ documentId, selectedText, question, threadId? }` → **streams** answer + citations. Creates a thread if `threadId` is absent and the learner chose "Open chat".
- `GET /api/threads/:id/messages`
- `POST /api/notes` / `PATCH /api/notes/:id` / `DELETE /api/notes/:id`
- `POST /api/notes/:id/check` — `{ noteText }` → `{ status, quote? }` (Haiku, debounced from client).
- `POST /api/highlights` / `DELETE /api/highlights/:id`

Stream Q&A responses (Server-Sent Events) so the first tokens appear immediately.

---

## 7. Cost discipline (treat as hard rules)

1. **Cache the document** on every call (§5.3). Never resend a full PDF or long text inline when it can be a cached `file_id` / cached block.
2. **Route by cost:** Haiku for note checks, Sonnet for Q&A, Opus only on explicit escalation.
3. **Debounce note checks** to pause/blur; skip trivially short notes.
4. **Keep outputs short** — tight `max_tokens`, terse system prompts. Output tokens cost ~5× input.
5. **Dedup uploads** by SHA-256 so a document is uploaded to the Files API at most once.
6. **Let citations do the quoting** instead of prompting Claude to echo long passages (`cited_text` is free on output).
7. For any future bulk/offline pass over many documents, use the **Batch API** (50% cheaper) — not for interactive calls.

---

## 8. Security & privacy

- The Anthropic API key lives **only** in backend env (`ANTHROPIC_API_KEY`). Never ship it to the client, never log it.
- Validate uploads (type, size ≤ 32 MB, page count ≤ 100 before sending; split otherwise).
- Rate-limit `/api/ask` and `/api/notes/:id/check` per user/session.
- If deployed for multiple students, scope every document/highlight/note/thread to a user id and enforce it on every query.

---

## 9. Coding conventions

- TypeScript everywhere; shared types in `/shared` (`Document`, `Highlight`, `Note`, `Thread`, `Message`, `Citation`).
- All Anthropic SDK usage is confined to `/server/claude` — one module owns model selection, caching, and citation parsing. The rest of the app calls typed helpers, not the SDK.
- Wrap every Claude call in try/catch; on an auth/credential error surface a clear message; on transient errors, retry with backoff once.
- No secrets in the repo; use `.env` and `.env.example`.
- Small, composable React components. Selection logic and the popover live in their own module; the notes panel and the thread panel are separate.
- Prefer boring, readable code over cleverness — this is a learning tool, keep it maintainable.

---

## 10. Build order (milestones)

1. **Prove the core loop (script, no UI):** upload one PDF via Files API → cache it → ask a question with citations enabled → confirm `cited_text` points at the right passage. This retires the biggest technical risk first.
2. **Reader pane:** render a PDF (and plain text) on the left with a working text layer; text selection → popover; highlight + comment persisting to the DB. No AI yet.
3. **Select-to-ask:** wire the inline dialogue → `/api/ask` (Sonnet, cached doc, citations, streaming) → render short answer + quoted passage → "Open chat" promotes to a thread.
4. **Notes + fact-check:** notes panel; debounced `/api/notes/:id/check` (Haiku) with the small verdict indicator.
5. **Polish for students:** autosave everywhere, reload state on open, keyboard shortcuts, a plain "explain simply" toggle, empty states, and error states.

Ship milestone 1 before building the UI. Do not add features outside §2 without asking.

---

## 11. Gotchas (things that will bite)

- **Citations ✕ structured outputs** can't be combined — see §5.2. The note-checker uses citations + parsed text, not JSON schema mode.
- **Citations are all-or-none** across documents in one request.
- **PDF limits:** 100 pages / 32 MB per request; PDFs are token-heavy (~700–1,000 tokens/page including image tokens). Split long PDFs; lean on caching.
- **Cache TTL** is short by default (~5 min); an idle learner re-warms the cache on the next call. That's expected, not a bug.
- **Anchoring:** re-find highlights by quote + prefix/suffix, not stored coordinates, or they'll drift on re-render/zoom.
- **Verify beta headers and exact request shapes against the current docs** before finalizing Files API and citations wiring — these evolve. Docs: platform.claude.com/docs (PDF support, Citations, Prompt caching, Files API).