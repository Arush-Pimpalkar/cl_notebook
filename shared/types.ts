// Shared domain types (CLAUDE.md §4, §9). Both the frontend and the backend
// import from here — never redefine these shapes elsewhere.

export type DocumentKind = "concept" | "paper" | "claude_response" | "pdf";
export type DocumentSource = "pdf_file" | "text";
export type FactCheckStatus =
  | "pending"
  | "supported"
  | "contradicted"
  | "not_in_document"
  | "error";
export type MessageRole = "user" | "assistant";
export type NoteKind = "typed" | "handwritten";
// "claude" is reserved for passages you've asked Claude about (§ Feature 1);
// the others are user-pickable.
export type HighlightColor = "yellow" | "terracotta" | "blue" | "green" | "claude";

/** Text-quote anchor payload sent from the client when creating a highlight. */
export interface CreateHighlightInput {
  document_id: string;
  page: number | null;
  quote: string;
  prefix: string | null;
  suffix: string | null;
  color: HighlightColor;
}

/** A highlight plus any comment (note) attached to it — what the reader loads. */
export interface HighlightWithNote extends HighlightRow {
  comment: string | null;
  note_id: string | null;
}

export interface DocumentRow {
  id: string;
  title: string;
  kind: DocumentKind;
  source: DocumentSource;
  /** Anthropic Files API id — set for PDFs in Milestone 3. */
  file_id: string | null;
  /** Raw text for non-PDF documents. */
  content: string | null;
  /** SHA-256 of the bytes, used for upload dedup (§5.1). */
  content_hash: string;
  page_count: number | null;
  /** Local path to the stored PDF bytes (so we can render before Files API). */
  storage_path: string | null;
  /** Set for splits of a >100-page PDF (§4.1). */
  parent_document_id: string | null;
  created_at: string;
}

/** Text-quote anchor (§4.3 / W3C Web Annotation): quote + surrounding context. */
export interface HighlightRow {
  id: string;
  document_id: string;
  page: number | null;
  quote: string;
  prefix: string | null;
  suffix: string | null;
  color: string;
  created_at: string;
}

export interface NoteRow {
  id: string;
  document_id: string;
  body: string;
  highlight_id: string | null;
  /** 'handwritten' notes carry an ink image; body holds the on-device transcription. */
  kind: NoteKind;
  ink_path: string | null;
  fact_check_status: FactCheckStatus;
  fact_check_quote: string | null;
  updated_at: string;
}

export interface ThreadRow {
  id: string;
  document_id: string;
  anchor_quote: string | null;
  highlight_id: string | null;
  created_at: string;
}

export interface MessageRow {
  id: string;
  thread_id: string;
  role: MessageRole;
  content: string;
  /** JSON string of Citation[] returned by Claude (§4.5). */
  citations: string | null;
  created_at: string;
}

/** A message with its citations parsed — what the reader loads for a thread. */
export interface MessageView {
  id: string;
  role: MessageRole;
  content: string;
  citations: unknown[];
}

/** A thread plus its ordered messages (§4.4, §4.5). */
export interface ThreadView {
  id: string;
  document_id: string;
  anchor_quote: string | null;
  highlight_id: string | null;
  created_at: string;
  messages: MessageView[];
}

/** A citation returned by Claude's citations feature (§5.2). */
export interface Citation {
  cited_text: string;
  document_title?: string | null;
  document_index?: number;
  // PDF -> page_location; plain text -> char_location.
  start_page_number?: number;
  end_page_number?: number;
  start_char_index?: number;
  end_char_index?: number;
}
