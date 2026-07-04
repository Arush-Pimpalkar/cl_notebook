"use client";

// The real, interactive reader for a document. Owns highlight state, the
// selection popover, the anchored highlight overlay, the click-to-view comment
// popover, and the work-panel tabs.
//
// Model: selecting text opens a popover with Comment and Ask Claude. "Comment"
// opens a small editor (color + optional text) — saving always creates a
// highlight; a note is attached only when text was written. So "just highlight"
// = save with blank text. Clicking an existing highlight reopens it to read,
// edit, or delete the comment (or the highlight).
//
// Highlights are anchored by text quote (lib/anchor), never by pixels, and are
// painted as translucent overlay boxes computed from the live text — so they
// survive reflow, font load, and resize. Text documents are fully interactive;
// PDF selection/highlighting is the next step, so PDFs render read-only here.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  DocumentRow,
  FactCheckStatus,
  HighlightColor,
  HighlightRow,
  HighlightWithNote,
  NoteRow,
  ThreadView,
} from "@/shared/types";
import { anchorFromRange, findAnchorRange, type TextAnchor } from "@/lib/anchor";
import { captureHandwriting, handwritingAvailable } from "@/lib/handwriting";
import TextContent from "./TextContent";
import PdfViewLoader from "./PdfViewLoader";

const ACCENT = "#c2410c";

const HL_BG: Record<HighlightColor, string> = {
  yellow: "rgba(234,179,8,0.32)",
  terracotta: "rgba(194,65,12,0.26)",
  blue: "rgba(37,99,164,0.24)",
  green: "rgba(22,120,80,0.24)",
  claude: "rgba(193,95,60,0.32)", // #c15f3c — passages asked about
};
const SWATCH: Record<HighlightColor, string> = {
  yellow: "#eab308",
  terracotta: "#c2410c",
  blue: "#2563a4",
  green: "#16794f",
  claude: "#c15f3c",
};
// "claude" is applied automatically to asked-about passages, so it isn't offered
// as a manual swatch.
const PICKABLE_COLORS: HighlightColor[] = ["yellow", "terracotta", "blue", "green"];
const KIND_LABEL: Record<DocumentRow["kind"], string> = {
  concept: "CONCEPT",
  paper: "PAPER",
  claude_response: "RESPONSE",
  pdf: "PDF",
};

type Box = { hid: string; top: number; left: number; width: number; height: number; color: HighlightColor };
type SelState = { rect: DOMRect; anchor: TextAnchor; page: number | null };
type ActiveState = { hid: string; rect: DOMRect };
type AskCitation = { type?: string; cited_text: string; start_page_number?: number; document_title?: string };
type AskState = { rect: DOMRect; anchor: TextAnchor; page: number | null };

// Citations for text docs carry the raw content slice (with markdown markers);
// tidy it for display.
function cleanCite(text: string): string {
  return text.replace(/^#+\s*/gm, "").replace(/\s+/g, " ").trim();
}

function ClaudeMark({ size = 12, stroke = ACCENT, width = 2 }: { size?: number; stroke?: string; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2" />
    </svg>
  );
}

// A popover pinned to a viewport rect, measured and clamped so it never clips.
function AnchoredPopover({ rect, children }: { rect: DOMRect; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const gap = 10;
    let top = rect.top - gap - h; // prefer above the selection
    if (top < 12) top = rect.bottom + gap; // otherwise below
    let left = rect.left + rect.width / 2 - w / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - w - 12));
    setPos((prev) => (prev && prev.left === left && prev.top === top ? prev : { left, top }));
  });

  return (
    <div
      ref={ref}
      style={{
        position: "fixed",
        left: pos?.left ?? -9999,
        top: pos?.top ?? -9999,
        visibility: pos ? "visible" : "hidden",
        zIndex: 40,
      }}
    >
      {children}
    </div>
  );
}

// Small, non-alarming fact-check indicator next to a note (§2 Feature 4).
function NoteStatus({ status, checking, body }: { status: FactCheckStatus; checking: boolean; body: string }) {
  if (checking) {
    return (
      <span className="flex items-center gap-[5px] font-mono text-[9.5px] tracking-[0.06em] text-[#a99e8d]">
        <span className="h-[9px] w-[9px] animate-spin rounded-full border-[1.5px] border-[#cabfa9] border-t-transparent" />
        CHECKING…
      </span>
    );
  }
  if (status === "supported") {
    return (
      <span className="flex items-center gap-[5px] font-mono text-[9.5px] tracking-[0.06em] text-[#5a8a5f]">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#5a9e6a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
        SUPPORTED
      </span>
    );
  }
  if (status === "contradicted") {
    return (
      <span className="flex items-center gap-[5px] font-mono text-[9.5px] tracking-[0.06em] text-[#b4402a]">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#c2410c" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><path d="M12 9v4M12 17h.01" /></svg>
        CONTRADICTED
      </span>
    );
  }
  if (status === "not_in_document") {
    return (
      <span className="flex items-center gap-[5px] font-mono text-[9.5px] tracking-[0.06em] text-[#8a8175]">
        <span className="h-[7px] w-[7px] rounded-full bg-[#b7ac9a]" />
        NOT IN DOCUMENT
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="flex items-center gap-[5px] font-mono text-[9.5px] tracking-[0.06em] text-[#9a7d45]">
        <span className="h-[7px] w-[7px] rounded-full bg-[#c9a24a]" />
        CHECK FAILED
      </span>
    );
  }
  // pending
  return (
    <span className="font-mono text-[9.5px] tracking-[0.06em] text-[#c3b8a6]">
      {body.trim().length < 15 ? "KEEP TYPING…" : "SAVED"}
    </span>
  );
}

export default function ReaderWorkspace({
  document: doc,
  initialHighlights,
  initialThreads,
  initialNotes,
}: {
  document: DocumentRow;
  initialHighlights: HighlightWithNote[];
  initialThreads: ThreadView[];
  initialNotes: NoteRow[];
}) {
  const isPdf = doc.source === "pdf_file";
  const [highlights, setHighlights] = useState<HighlightWithNote[]>(initialHighlights);
  const [tab, setTab] = useState<"chat" | "highlights" | "notes">("chat");
  const [notes, setNotes] = useState<NoteRow[]>(initialNotes);
  const [checkingIds, setCheckingIds] = useState<Set<string>>(() => new Set());
  const [canHandwrite, setCanHandwrite] = useState(false);
  const noteTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [sel, setSel] = useState<SelState | null>(null);
  const [commenting, setCommenting] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [color, setColor] = useState<HighlightColor>("terracotta");
  const [active, setActive] = useState<ActiveState | null>(null);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const [ask, setAsk] = useState<AskState | null>(null);
  const [askQuestion, setAskQuestion] = useState("");
  const [askAnswer, setAskAnswer] = useState("");
  const [askCitations, setAskCitations] = useState<AskCitation[]>([]);
  const [askStatus, setAskStatus] = useState<"idle" | "streaming" | "done" | "error">("idle");
  const [askError, setAskError] = useState<string | null>(null);
  const [threads, setThreads] = useState<ThreadView[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [chatStreaming, setChatStreaming] = useState(false);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [busy, setBusy] = useState(false);
  const [explainSimply, setExplainSimply] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;
  const lastMsgLen = activeThread?.messages[activeThread.messages.length - 1]?.content.length ?? 0;
  const boxesRef = useRef<Box[]>([]);
  boxesRef.current = boxes;

  // --- highlight overlay -----------------------------------------------------

  const recompute = useCallback(() => {
    const root = contentRef.current;
    const scroller = scrollRef.current;
    if (!root || !scroller) return;
    const sRect = scroller.getBoundingClientRect();
    const next: Box[] = [];
    for (const h of highlights) {
      const range = findAnchorRange(root, { quote: h.quote, prefix: h.prefix ?? "", suffix: h.suffix ?? "" });
      if (!range) continue;
      const rects = range.getClientRects();
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (r.width < 1 || r.height < 1) continue;
        next.push({
          hid: h.id,
          top: r.top - sRect.top + scroller.scrollTop,
          left: r.left - sRect.left + scroller.scrollLeft,
          width: r.width,
          height: r.height,
          color: h.color as HighlightColor,
        });
      }
    }
    setBoxes(next);
  }, [highlights]);

  useLayoutEffect(() => {
    recompute();
  }, [recompute]);

  useEffect(() => {
    // Coalesce bursts (PDF pages and text layers render asynchronously and fire
    // many resize events) into one measurement per frame.
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(recompute);
    };
    recompute();
    // Web fonts reflow text; PDF pages/text layers stream in over ~1–2s.
    const timers = [300, 900, 1800].map((ms) => setTimeout(recompute, ms));
    const ro = new ResizeObserver(schedule);
    if (contentRef.current) ro.observe(contentRef.current);
    window.addEventListener("resize", schedule);
    document.fonts?.ready?.then?.(recompute);
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      ro.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [recompute]);

  // --- selection + click hit-testing ----------------------------------------

  const clearSelection = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setSel(null);
    setCommenting(false);
    setCommentText("");
  }, []);

  const onMouseUp = useCallback(() => {
    const selection = window.getSelection();
    const root = contentRef.current;
    if (!root || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
      if (!commenting) setSel(null);
      return;
    }
    const range = selection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;
    const anchor = anchorFromRange(root, range);
    if (!anchor) return;
    setActive(null);
    setSel({ rect: range.getBoundingClientRect(), anchor, page: pageOf(range.startContainer) });
    setCommenting(false);
    setCommentText("");
  }, [commenting]);

  // For PDFs, react-pdf tags each page div with data-page-number; text docs have none.
  function pageOf(node: Node): number | null {
    let el: Node | null = node;
    while (el && el !== contentRef.current) {
      if (el instanceof HTMLElement && el.dataset.pageNumber) {
        const n = parseInt(el.dataset.pageNumber, 10);
        return Number.isFinite(n) ? n : null;
      }
      el = el.parentNode;
    }
    return null;
  }

  // Click (not drag) on a highlighted span reopens that highlight.
  const onContentClick = useCallback((e: React.MouseEvent) => {
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return; // a drag-selection, handled by onMouseUp
    const scroller = scrollRef.current;
    if (!scroller) return;
    const sRect = scroller.getBoundingClientRect();
    const cx = e.clientX - sRect.left + scroller.scrollLeft;
    const cy = e.clientY - sRect.top + scroller.scrollTop;
    const hit = boxesRef.current.find(
      (b) => cx >= b.left && cx <= b.left + b.width && cy >= b.top && cy <= b.top + b.height,
    );
    if (!hit) {
      setActive(null);
      return;
    }
    const h = highlights.find((x) => x.id === hit.hid);
    if (!h) return;
    // A passage you asked Claude about opens that conversation; a plain
    // highlight opens its comment.
    const thread = threads.find((t) => t.highlight_id === h.id);
    if (thread) {
      setSel(null);
      setActive(null);
      setTab("chat");
      setActiveThreadId(thread.id);
      return;
    }
    openView(h);
  }, [highlights, threads]);

  function openView(h: HighlightWithNote) {
    const root = contentRef.current;
    if (!root) return;
    const range = findAnchorRange(root, { quote: h.quote, prefix: h.prefix ?? "", suffix: h.suffix ?? "" });
    if (!range) return;
    setSel(null);
    setEditing(false);
    setEditText(h.comment ?? "");
    setActive({ hid: h.id, rect: range.getBoundingClientRect() });
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        clearSelection();
        setActive(null);
        setAsk(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearSelection]);

  // Keep the chat pinned to the newest message as it streams in.
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [activeThreadId, lastMsgLen]);

  // "Explain simply" persists across sessions (§10.5).
  useEffect(() => {
    setExplainSimply(localStorage.getItem("clnb-explain") === "1");
  }, []);
  useEffect(() => {
    localStorage.setItem("clnb-explain", explainSimply ? "1" : "0");
  }, [explainSimply]);

  // The native PencilKit handwriting plugin only exists in the Capacitor app.
  useEffect(() => {
    setCanHandwrite(handwritingAvailable());
  }, []);

  function onScroll() {
    setActive(null);
    if (!commenting) setSel(null);
  }

  // --- create / edit / delete ------------------------------------------------

  async function save() {
    if (!sel || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/highlights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: doc.id,
          page: sel.page,
          quote: sel.anchor.quote,
          prefix: sel.anchor.prefix,
          suffix: sel.anchor.suffix,
          color,
        }),
      });
      if (!res.ok) throw new Error("highlight failed");
      const hl = (await res.json()) as HighlightRow;

      let comment: string | null = null;
      let note_id: string | null = null;
      const text = commentText.trim();
      if (text) {
        const nres = await fetch("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ document_id: doc.id, highlight_id: hl.id, body: text }),
        });
        if (nres.ok) {
          const note = await nres.json();
          comment = note.body;
          note_id = note.id;
        }
      }
      setHighlights((prev) => [...prev, { ...hl, comment, note_id }]);
      clearSelection();
    } catch {
      /* keep the selection so the user can retry */
    } finally {
      setBusy(false);
    }
  }

  function activeHighlight(): HighlightWithNote | undefined {
    return active ? highlights.find((h) => h.id === active.hid) : undefined;
  }

  async function saveEdit() {
    const h = activeHighlight();
    if (!h || busy) return;
    setBusy(true);
    const text = editText.trim();
    try {
      if (h.note_id) {
        if (text) {
          await fetch(`/api/notes/${h.note_id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ body: text }),
          });
          patchHighlight(h.id, { comment: text });
        } else {
          await fetch(`/api/notes/${h.note_id}`, { method: "DELETE" });
          patchHighlight(h.id, { comment: null, note_id: null });
        }
      } else if (text) {
        const nres = await fetch("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ document_id: doc.id, highlight_id: h.id, body: text }),
        });
        if (nres.ok) {
          const note = await nres.json();
          patchHighlight(h.id, { comment: note.body, note_id: note.id });
        }
      }
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  function patchHighlight(id: string, patch: Partial<HighlightWithNote>) {
    setHighlights((prev) => prev.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  }

  async function deleteComment() {
    const h = activeHighlight();
    if (!h || !h.note_id) return;
    patchHighlight(h.id, { comment: null, note_id: null });
    setEditing(false);
    setEditText("");
    await fetch(`/api/notes/${h.note_id}`, { method: "DELETE" }).catch(() => {});
  }

  async function removeHighlight(id: string) {
    setHighlights((prev) => prev.filter((h) => h.id !== id));
    setActive((a) => (a?.hid === id ? null : a));
    await fetch(`/api/highlights/${id}`, { method: "DELETE" }).catch(() => {});
  }

  function scrollToHighlight(h: HighlightWithNote) {
    const root = contentRef.current;
    const scroller = scrollRef.current;
    if (!root || !scroller) return;
    const range = findAnchorRange(root, { quote: h.quote, prefix: h.prefix ?? "", suffix: h.suffix ?? "" });
    if (!range) return;
    const r = range.getBoundingClientRect();
    const sRect = scroller.getBoundingClientRect();
    scroller.scrollTo({ top: r.top - sRect.top + scroller.scrollTop - 100, behavior: "smooth" });
  }

  function openAsk() {
    if (!sel) return;
    setAsk({ rect: sel.rect, anchor: sel.anchor, page: sel.page });
    setAskQuestion("");
    setAskAnswer("");
    setAskCitations([]);
    setAskStatus("idle");
    setAskError(null);
    clearSelection();
  }

  function closeAsk() {
    setAsk(null);
    setAskQuestion("");
    setAskAnswer("");
    setAskCitations([]);
    setAskStatus("idle");
    setAskError(null);
  }

  async function submitAsk() {
    const q = askQuestion.trim();
    if (!ask || !q || askStatus === "streaming") return;
    setAskStatus("streaming");
    setAskAnswer("");
    setAskCitations([]);
    setAskError(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: doc.id, selectedText: ask.anchor.quote, question: q, explain: explainSimply }),
      });
      if (!res.ok || !res.body) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error ?? "Claude could not answer.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let answer = "";
      const cites: AskCitation[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          const ev = JSON.parse(line.slice(5).trim());
          if (ev.type === "text") {
            answer += ev.text;
            setAskAnswer(answer);
          } else if (ev.type === "citation") {
            cites.push(ev.citation as AskCitation);
            setAskCitations([...cites]);
          } else if (ev.type === "error") {
            throw new Error(ev.message);
          }
        }
      }
      setAskStatus("done");
    } catch (err) {
      setAskError(err instanceof Error ? err.message : "Something went wrong.");
      setAskStatus("error");
    }
  }

  async function openChat() {
    if (!ask) return;
    const anchor = ask.anchor;
    const page = ask.page;
    const q = askQuestion.trim();
    const answer = askAnswer;
    const cites = askCitations;
    setTab("chat");
    closeAsk();
    try {
      // Mark the asked-about passage with the Claude color so it stays visible.
      let highlightId: string | null = null;
      try {
        const hres = await fetch("/api/highlights", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            document_id: doc.id,
            page,
            quote: anchor.quote,
            prefix: anchor.prefix,
            suffix: anchor.suffix,
            color: "claude",
          }),
        });
        if (hres.ok) {
          const hl = await hres.json();
          highlightId = hl.id;
          setHighlights((prev) => [...prev, { ...hl, comment: null, note_id: null }]);
        }
      } catch {
        /* highlight is best-effort; the thread still gets created */
      }

      const res = await fetch("/api/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: doc.id,
          anchorQuote: anchor.quote,
          highlightId,
          messages: [
            { role: "user", content: q },
            { role: "assistant", content: answer, citations: cites },
          ],
        }),
      });
      if (!res.ok) throw new Error("thread failed");
      const created = await res.json();
      const view: ThreadView = {
        id: created.id,
        document_id: doc.id,
        anchor_quote: anchor.quote,
        highlight_id: highlightId,
        created_at: created.created_at ?? new Date().toISOString(),
        messages: [
          { id: uid(), role: "user", content: q, citations: [] },
          { id: uid(), role: "assistant", content: answer, citations: cites },
        ],
      };
      setThreads((prev) => [view, ...prev]);
      setActiveThreadId(view.id);
    } catch {
      /* the exchange stays in the (now closed) dialogue's history on the server side only if it succeeded */
    }
  }

  function uid() {
    return crypto.randomUUID();
  }

  function updateThread(id: string, updater: (t: ThreadView) => ThreadView) {
    setThreads((prev) => prev.map((t) => (t.id === id ? updater(t) : t)));
  }

  function updateAssistant(tid: string, mid: string, content: string, citations: AskCitation[]) {
    updateThread(tid, (t) => ({
      ...t,
      messages: t.messages.map((m) => (m.id === mid ? { ...m, content, citations } : m)),
    }));
  }

  async function sendFollowup() {
    const q = chatInput.trim();
    const tid = activeThreadId;
    if (!q || !tid || chatStreaming) return;
    setChatInput("");
    setChatStreaming(true);
    const asstId = uid();
    updateThread(tid, (t) => ({
      ...t,
      messages: [
        ...t.messages,
        { id: uid(), role: "user", content: q, citations: [] },
        { id: asstId, role: "assistant", content: "", citations: [] },
      ],
    }));
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId: tid, question: q, explain: explainSimply }),
      });
      if (!res.ok || !res.body) {
        const e = await res.json().catch(() => ({}));
        throw new Error(e.error ?? "Claude could not answer.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let answer = "";
      const cites: AskCitation[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          const ev = JSON.parse(line.slice(5).trim());
          if (ev.type === "text") {
            answer += ev.text;
            updateAssistant(tid, asstId, answer, cites);
          } else if (ev.type === "citation") {
            cites.push(ev.citation as AskCitation);
            updateAssistant(tid, asstId, answer, [...cites]);
          } else if (ev.type === "error") {
            throw new Error(ev.message);
          }
        }
      }
    } catch (err) {
      updateAssistant(tid, asstId, err instanceof Error ? err.message : "Something went wrong.", []);
    } finally {
      setChatStreaming(false);
    }
  }

  // --- notes (fact-checked, §5.4) --------------------------------------------

  function patchNote(id: string, patch: Partial<NoteRow>) {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  }

  function setChecking(id: string, on: boolean) {
    setCheckingIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function addNote() {
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: doc.id, body: "" }),
      });
      if (!res.ok) return;
      const note = (await res.json()) as NoteRow;
      setNotes((prev) => [...prev, note]);
    } catch {
      /* ignore */
    }
  }

  async function removeNote(id: string) {
    clearTimeout(noteTimers.current[id]);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    try {
      await fetch(`/api/notes/${id}`, { method: "DELETE" });
    } catch {
      /* optimistic */
    }
  }

  // Native PencilKit capture → on-device text + ink → persisted + fact-checked.
  async function addHandwrittenNote() {
    try {
      const cap = await captureHandwriting();
      if (!cap || !cap.text.trim()) return; // cancelled or empty
      const res = await fetch("/api/notes/handwritten", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: doc.id, text: cap.text, inkPngBase64: cap.pngBase64 }),
      });
      if (res.ok) {
        const note = (await res.json()) as NoteRow;
        setNotes((prev) => [...prev, note]);
      }
    } catch {
      /* ignore */
    }
  }

  // Type → local update + debounced save/fact-check (§2 Feature 4).
  function editNote(id: string, body: string) {
    patchNote(id, { body, fact_check_status: "pending", fact_check_quote: null });
    clearTimeout(noteTimers.current[id]);
    noteTimers.current[id] = setTimeout(() => flushNote(id, body), 800);
  }

  async function flushNote(id: string, body: string) {
    clearTimeout(noteTimers.current[id]);
    try {
      await fetch(`/api/notes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (body.trim().length < 15) {
        patchNote(id, { fact_check_status: "pending", fact_check_quote: null });
        return;
      }
      setChecking(id, true);
      const res = await fetch(`/api/notes/${id}/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noteText: body }),
      });
      if (!res.ok) {
        patchNote(id, { fact_check_status: "error" });
        return;
      }
      const { status, quote } = (await res.json()) as { status: FactCheckStatus; quote: string | null };
      patchNote(id, { fact_check_status: status, fact_check_quote: quote ?? null });
    } catch {
      patchNote(id, { fact_check_status: "error" });
    } finally {
      setChecking(id, false);
    }
  }

  const active_h = activeHighlight();

  return (
    <div className="flex h-screen w-full flex-col bg-[#efe9df] font-sans text-[#26221e]" style={{ "--accent": ACCENT } as React.CSSProperties}>
      {/* ===== TOP BAR ===== */}
      <header className="flex h-[58px] flex-none items-center gap-[14px] border-b border-[#e5dfd4] bg-[#f6f2ea] px-[18px]">
        <a href="/" className="flex h-[30px] w-[30px] items-center justify-center rounded-[8px] text-[#6f665b] hover:bg-[#ece5d8]" aria-label="Back to library">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
        </a>
        <div className="flex min-w-0 items-center gap-[10px]">
          <span className="rounded-[5px] bg-[rgba(194,65,12,0.10)] px-[7px] py-[3px] font-mono text-[10px] font-medium tracking-[0.12em] text-[var(--accent)]">{KIND_LABEL[doc.kind]}</span>
          <span className="truncate text-[14.5px] font-semibold text-[#2c2721]">{doc.title}</span>
        </div>
        <div className="flex-1" />
        <button
          onClick={() => setExplainSimply((v) => !v)}
          title="Ask Claude to explain in simpler terms"
          className={`flex items-center gap-[6px] rounded-full border px-[11px] py-[5px] text-[11px] font-medium transition-colors ${
            explainSimply
              ? "border-[var(--accent)] bg-[rgba(194,65,12,0.08)] text-[var(--accent)]"
              : "border-[#e2dbcf] text-[#8a8175] hover:text-[#514a41]"
          }`}
        >
          <span className={`h-[6px] w-[6px] rounded-full ${explainSimply ? "bg-[var(--accent)]" : "bg-[#c9bda6]"}`} />
          Explain simply
        </button>
        <div className="mx-[4px] h-[22px] w-px bg-[#e2dbcf]" />
        <div className="flex items-center gap-[2px] text-[#6f665b]">
          <button className="cursor-pointer px-[6px] py-[5px] text-[11px] hover:text-[#2c2721]">A</button>
          <button className="cursor-pointer px-[6px] py-[5px] text-[15px] hover:text-[#2c2721]">A</button>
        </div>
        <div className="ml-[4px] flex h-[30px] w-[30px] items-center justify-center rounded-full text-[11px] font-semibold text-white" style={{ background: "linear-gradient(135deg,#d8c9b4,#b79a7c)" }}>R</div>
      </header>

      {/* ===== BODY ===== */}
      <div className="flex min-h-0 flex-1">
        {/* ---- LEFT: READER ---- */}
        <div ref={scrollRef} onScroll={onScroll} className="rdr-scroll relative flex-1 overflow-y-auto bg-[#e9e3d7]">
          {/* One anchoring root for both: the reflowed text OR the PDF text layer. */}
          <div ref={contentRef} onMouseUp={onMouseUp} onClick={onContentClick}>
            {isPdf ? (
              <PdfViewLoader fileUrl={`/api/documents/${doc.id}/file`} title={doc.title} />
            ) : (
              <TextContent title={doc.title} content={doc.content ?? ""} />
            )}
          </div>
          <div className="pointer-events-none absolute left-0 top-0 w-full">
            {boxes.map((b, i) =>
              b.color === "claude" ? (
                // Asked-about passages are underlined in the Claude color, not filled.
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    top: b.top + b.height - 3,
                    left: b.left,
                    width: b.width,
                    height: 2,
                    background: SWATCH.claude,
                    borderRadius: 1,
                  }}
                />
              ) : (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    top: b.top,
                    left: b.left,
                    width: b.width,
                    height: b.height,
                    background: HL_BG[b.color],
                    borderRadius: 2,
                    mixBlendMode: "multiply",
                  }}
                />
              ),
            )}
          </div>
        </div>

        {/* ---- RIGHT: WORK PANEL ---- */}
        <aside className="hidden w-[430px] flex-none flex-col border-l border-[#e5dfd4] bg-[#f6f2ea] lg:flex">
          <div className="border-b border-[#ece5d8] px-[16px] pt-[14px] pb-[12px]">
            <div className="flex rounded-[9px] bg-[#ebe4d7] p-[3px]">
              <button onClick={() => setTab("chat")} className={`flex-1 rounded-[7px] py-[7px] text-center text-[12.5px] font-semibold ${tab === "chat" ? "bg-white text-[#2c2721] shadow-[0_1px_3px_rgba(52,42,30,0.08)]" : "text-[#8a8175]"}`}>Chat</button>
              <button onClick={() => setTab("highlights")} className={`flex-1 rounded-[7px] py-[7px] text-center text-[12.5px] font-semibold ${tab === "highlights" ? "bg-white text-[#2c2721] shadow-[0_1px_3px_rgba(52,42,30,0.08)]" : "text-[#8a8175]"}`}>
                Highlights <span className="font-mono text-[11px] text-[#a99e8d]">{highlights.length}</span>
              </button>
              <button onClick={() => setTab("notes")} className={`flex-1 rounded-[7px] py-[7px] text-center text-[12.5px] font-semibold ${tab === "notes" ? "bg-white text-[#2c2721] shadow-[0_1px_3px_rgba(52,42,30,0.08)]" : "text-[#8a8175]"}`}>
                Notes <span className="font-mono text-[11px] text-[#a99e8d]">{notes.length}</span>
              </button>
            </div>
          </div>

          {tab === "highlights" ? (
            <div className="rdr-scroll flex-1 overflow-y-auto px-[16px] py-[14px]">
              {highlights.length === 0 ? (
                <p className="mt-[40px] text-center text-[12.5px] leading-[1.6] text-[#a99e8d]">
                  No highlights yet. Select text in the document and choose Comment.
                </p>
              ) : (
                <ul className="space-y-[10px]">
                  {highlights.map((h) => (
                    <li key={h.id} className="group rounded-[9px] border border-[#ece4d4] bg-[#fbf8f1] px-[12px] py-[10px]">
                      <div className="flex items-start gap-[8px]">
                        <span className="mt-[5px] h-[9px] w-[9px] flex-none rounded-full" style={{ background: SWATCH[h.color as HighlightColor] }} />
                        <button onClick={() => scrollToHighlight(h)} className="min-w-0 flex-1 text-left">
                          <div className="line-clamp-3 text-[12.5px] italic leading-[1.5] text-[#5f574d]">“{h.quote}”</div>
                          {h.comment && <div className="mt-[6px] rounded-[6px] bg-[#f1ebdd] px-[8px] py-[6px] text-[12px] leading-[1.5] text-[#4c443a]">{h.comment}</div>}
                        </button>
                        <button onClick={() => removeHighlight(h.id)} className="flex-none text-[15px] leading-none text-[#c3b8a6] opacity-0 transition-opacity hover:text-[#8a8175] group-hover:opacity-100" aria-label="Delete highlight">×</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : tab === "notes" ? (
            <div className="rdr-scroll flex-1 overflow-y-auto px-[16px] py-[14px]">
              <div className="mb-[12px] flex gap-[8px]">
                <button onClick={addNote} className="flex flex-1 items-center justify-center gap-[6px] rounded-[9px] border border-dashed border-[#d8cdb9] py-[9px] text-[12.5px] font-medium text-[#8a7f6f] hover:border-[#c9bda6] hover:text-[#6f665b]">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>
                  New note
                </button>
                {canHandwrite && (
                  <button onClick={addHandwrittenNote} className="flex items-center justify-center gap-[6px] rounded-[9px] border border-dashed border-[#d8cdb9] px-[14px] py-[9px] text-[12.5px] font-medium text-[#8a7f6f] hover:border-[#c9bda6] hover:text-[#6f665b]" title="Write with Apple Pencil">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z" /><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" /><path d="M2 2l7.586 7.586" /></svg>
                    Handwrite
                  </button>
                )}
              </div>
              {notes.length === 0 ? (
                <p className="mt-[30px] text-center text-[12.5px] leading-[1.6] text-[#a99e8d]">
                  Jot down what you&rsquo;re learning. Each note is checked against the document as you write.
                </p>
              ) : (
                <ul className="space-y-[12px]">
                  {notes.map((n) => (
                    <li key={n.id} className="group rounded-[10px] border border-[#ece4d4] bg-[#fbf8f1] px-[11px] pt-[9px] pb-[10px]">
                      <div className="mb-[5px] flex items-center gap-[7px]">
                        <NoteStatus status={n.fact_check_status} checking={checkingIds.has(n.id)} body={n.body} />
                        <div className="flex-1" />
                        <button onClick={() => removeNote(n.id)} className="text-[14px] leading-none text-[#c3b8a6] opacity-0 transition-opacity hover:text-[#8a8175] group-hover:opacity-100" aria-label="Delete note">×</button>
                      </div>
                      {n.kind === "handwritten" && n.ink_path && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/notes/${n.id}/ink`} alt="Handwritten note" className="mb-[7px] w-full rounded-[6px] border border-[#ece4d4] bg-white" />
                      )}
                      <textarea
                        value={n.body}
                        onChange={(e) => editNote(n.id, e.target.value)}
                        onBlur={() => flushNote(n.id, n.body)}
                        placeholder="Write a note…"
                        rows={2}
                        className="w-full resize-none bg-transparent text-[13px] leading-[1.55] text-[#332e28] placeholder:text-[#ada294] focus:outline-none"
                      />
                      {n.fact_check_quote && (n.fact_check_status === "supported" || n.fact_check_status === "contradicted") && (
                        <div className="mt-[6px] border-l-2 border-[#d9cfbe] pl-[9px]">
                          <div className="mb-[2px] font-mono text-[9px] tracking-[0.09em] text-[#a99e8d]">FROM THE DOCUMENT</div>
                          <div className="line-clamp-3 text-[11.5px] italic leading-[1.5] text-[#6b6357]">“{cleanCite(n.fact_check_quote)}”</div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : activeThread ? (
            <>
              <div className="flex items-center gap-[8px] border-b border-[#ece5d8] px-[14px] py-[10px]">
                <button onClick={() => setActiveThreadId(null)} className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-[7px] text-[#6f665b] hover:bg-[#ece5d8]" aria-label="Back to conversations">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                </button>
                {activeThread.anchor_quote && (
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-[9px] tracking-[0.1em] text-[#a99e8d]">THREAD ANCHOR</div>
                    <div className="truncate text-[12px] italic text-[#5f574d]">“{activeThread.anchor_quote}”</div>
                  </div>
                )}
              </div>
              <div ref={chatScrollRef} className="rdr-scroll flex-1 overflow-y-auto px-[16px] pt-[16px] pb-[8px]">
                {activeThread.messages.map((m) =>
                  m.role === "user" ? (
                    <div key={m.id} className="mb-[16px] flex justify-end">
                      <div className="max-w-[80%] rounded-[13px_13px_4px_13px] bg-[var(--accent)] px-[13px] py-[9px] text-[13px] leading-[1.55] text-white">{m.content}</div>
                    </div>
                  ) : (
                    <div key={m.id} className="mb-[20px] flex gap-[9px]">
                      <div className="mt-[2px] flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[6px] border border-[#e6dcc9] bg-[#efe7d8]"><ClaudeMark /></div>
                      <div className="min-w-0">
                        <p className="mb-[9px] whitespace-pre-line text-[13.5px] leading-[1.64] text-[#332e28]">
                          {m.content || <span className="text-[#a99e8d]">…</span>}
                        </p>
                        {(m.citations as AskCitation[]).slice(0, 1).map((c, j) => (
                          <div key={j} className="rounded-r-[7px] border-l-2 border-[var(--accent)] bg-[rgba(194,65,12,0.05)] px-[11px] py-[8px]">
                            <div className="mb-[4px] font-mono text-[9.5px] tracking-[0.09em] text-[var(--accent)]">FROM THE DOCUMENT{c.start_page_number ? ` · p.${c.start_page_number}` : ""}</div>
                            <div className="line-clamp-3 text-[12px] italic leading-[1.55] text-[#6b6357]">“{cleanCite(c.cited_text)}”</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ),
                )}
              </div>
              <div className="border-t border-[#ece5d8] bg-[#f6f2ea] px-[16px] pt-[12px] pb-[14px]">
                <div className="flex items-end gap-[8px] rounded-[12px] border border-[#e5dccd] bg-white py-[9px] pr-[10px] pl-[13px]">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); sendFollowup(); } }}
                    placeholder="Ask a follow-up…"
                    className="flex-1 bg-transparent py-[3px] text-[13px] leading-[1.5] text-[#332e28] placeholder:text-[#ada294] focus:outline-none"
                  />
                  <button onClick={sendFollowup} disabled={!chatInput.trim() || chatStreaming} className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-[8px] bg-[var(--accent)] hover:brightness-105 disabled:bg-[#d8cdb9]" aria-label="Send">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                  </button>
                </div>
                <div className="mt-[9px] flex items-center gap-[10px] px-[2px]">
                  <div className="flex items-center gap-[5px]">
                    <span className="h-[6px] w-[6px] rounded-full bg-[#5a9e6a]" />
                    <span className="font-mono text-[10px] text-[#8a8175]">Document in context · cached</span>
                  </div>
                  <div className="flex-1" />
                  <span className="font-mono text-[10px] text-[#a99e8d]">Sonnet 5</span>
                </div>
              </div>
            </>
          ) : threads.length > 0 ? (
            <div className="rdr-scroll flex-1 overflow-y-auto px-[16px] py-[14px]">
              <div className="mb-[10px] font-mono text-[10px] tracking-[0.1em] text-[#a99e8d]">CONVERSATIONS</div>
              <ul className="space-y-[8px]">
                {threads.map((t) => {
                  const last = t.messages[t.messages.length - 1];
                  return (
                    <li key={t.id}>
                      <button onClick={() => setActiveThreadId(t.id)} className="w-full rounded-[9px] border border-[#ece4d4] bg-[#fbf8f1] px-[12px] py-[10px] text-left hover:border-[#e0d6c4]">
                        {t.anchor_quote && <div className="mb-[3px] line-clamp-1 text-[12px] italic text-[#5f574d]">“{t.anchor_quote}”</div>}
                        <div className="line-clamp-2 text-[12.5px] leading-[1.5] text-[#4c443a]">{last ? last.content : "…"}</div>
                        <div className="mt-[4px] font-mono text-[9.5px] text-[#a99e8d]">{t.messages.length} message{t.messages.length === 1 ? "" : "s"}</div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-[28px] text-center">
              <div className="mb-[14px] flex h-[40px] w-[40px] items-center justify-center rounded-[11px] border border-[#e6dcc9] bg-[#efe7d8]"><ClaudeMark size={17} width={1.8} /></div>
              <div className="mb-[6px] text-[13.5px] font-semibold text-[#4a4239]">Ask about this document</div>
              <p className="max-w-[248px] text-[12.5px] leading-[1.6] text-[#8a8175]">Select any passage on the left, then choose <span className="font-medium text-[#6f665b]">Ask Claude</span>. Your conversations appear here, grounded in the document.</p>
            </div>
          )}
        </aside>
      </div>

      {/* ===== SELECTION POPOVER ===== */}
      {sel && (
        <AnchoredPopover rect={sel.rect}>
          <div className="overflow-hidden rounded-[12px] border border-[#eadfce] bg-[#fdfcf9] shadow-[0_24px_60px_-22px_rgba(52,42,30,0.55)]">
            {!commenting ? (
              <div className="flex items-center gap-[2px] p-[6px]" onMouseDown={(e) => e.preventDefault()}>
                <button onClick={() => setCommenting(true)} className="flex items-center gap-[7px] whitespace-nowrap rounded-[8px] px-[12px] py-[8px] text-[13px] font-medium text-[#4c443a] hover:bg-[#f1eadd]">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6f665b" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
                  Comment
                </button>
                <button onClick={openAsk} className="flex items-center gap-[7px] whitespace-nowrap rounded-[8px] bg-[var(--accent)] px-[12px] py-[8px] text-[13px] font-semibold text-white hover:brightness-105">
                  <ClaudeMark size={13} stroke="#fff" width={2.4} />
                  Ask Claude
                </button>
              </div>
            ) : (
              <div className="w-[300px] p-[11px]">
                <div className="mb-[9px] line-clamp-2 rounded-[6px] border-l-2 border-[var(--accent)] bg-[rgba(194,65,12,0.055)] px-[9px] py-[6px] text-[11.5px] italic leading-[1.45] text-[#6b6357]">“{sel.anchor.quote}”</div>
                <textarea autoFocus value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Add a comment (optional)…" rows={3} className="w-full resize-none rounded-[7px] border border-[#e7ded0] bg-white px-[9px] py-[7px] text-[12.5px] leading-[1.5] text-[#332e28] placeholder:text-[#ada294] focus:outline-none focus:ring-2 focus:ring-[rgba(194,65,12,0.15)]" />
                <div className="mt-[9px] flex items-center justify-between">
                  <div className="flex items-center gap-[7px]">
                    {PICKABLE_COLORS.map((c) => (
                      <button key={c} onClick={() => setColor(c)} aria-label={c} className="h-[16px] w-[16px] rounded-full" style={{ background: SWATCH[c], boxShadow: color === c ? `0 0 0 2px #fff, 0 0 0 3.5px ${SWATCH[c]}` : "none" }} />
                    ))}
                  </div>
                  <div className="flex items-center gap-[6px]">
                    <button onClick={clearSelection} className="rounded-[8px] px-[10px] py-[6px] text-[12px] font-medium text-[#8a8175] hover:text-[#4c443a]">Cancel</button>
                    <button onClick={save} disabled={busy} className="rounded-[8px] bg-[var(--accent)] px-[13px] py-[6px] text-[12px] font-semibold text-white hover:brightness-105 disabled:opacity-60">
                      {commentText.trim() ? "Save" : "Highlight"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </AnchoredPopover>
      )}

      {/* ===== VIEW / EDIT POPOVER (clicked highlight) ===== */}
      {active && active_h && (
        <AnchoredPopover rect={active.rect}>
          <div className="w-[288px] overflow-hidden rounded-[12px] border border-[#eadfce] bg-[#fdfcf9] shadow-[0_24px_60px_-22px_rgba(52,42,30,0.55)]">
            <div className="flex items-center justify-between px-[12px] pt-[10px] pb-[8px]">
              <div className="flex items-center gap-[7px]">
                <span className="h-[10px] w-[10px] rounded-full" style={{ background: SWATCH[active_h.color as HighlightColor] }} />
                <span className="font-mono text-[10px] tracking-[0.12em] text-[#a99e8d]">HIGHLIGHT</span>
              </div>
              <button onClick={() => setActive(null)} className="text-[15px] leading-none text-[#b6ac9d] hover:text-[#8a8175]" aria-label="Close">×</button>
            </div>
            <div className="px-[12px]">
              <div className="line-clamp-2 rounded-[6px] border-l-2 border-[var(--accent)] bg-[rgba(194,65,12,0.055)] px-[9px] py-[6px] text-[11.5px] italic leading-[1.45] text-[#6b6357]">“{active_h.quote}”</div>
            </div>

            {editing ? (
              <div className="px-[12px] pt-[10px] pb-[12px]">
                <textarea autoFocus value={editText} onChange={(e) => setEditText(e.target.value)} placeholder="Add a comment…" rows={3} className="w-full resize-none rounded-[7px] border border-[#e7ded0] bg-white px-[9px] py-[7px] text-[12.5px] leading-[1.5] text-[#332e28] placeholder:text-[#ada294] focus:outline-none focus:ring-2 focus:ring-[rgba(194,65,12,0.15)]" />
                <div className="mt-[9px] flex items-center justify-end gap-[6px]">
                  <button onClick={() => { setEditing(false); setEditText(active_h.comment ?? ""); }} className="rounded-[8px] px-[10px] py-[6px] text-[12px] font-medium text-[#8a8175] hover:text-[#4c443a]">Cancel</button>
                  <button onClick={saveEdit} disabled={busy} className="rounded-[8px] bg-[var(--accent)] px-[13px] py-[6px] text-[12px] font-semibold text-white hover:brightness-105 disabled:opacity-60">Save</button>
                </div>
              </div>
            ) : (
              <>
                <div className="px-[12px] pt-[10px]">
                  {active_h.comment ? (
                    <p className="text-[13px] leading-[1.55] text-[#3f382f]">{active_h.comment}</p>
                  ) : (
                    <p className="text-[12.5px] italic leading-[1.5] text-[#a99e8d]">No comment.</p>
                  )}
                </div>
                <div className="mt-[10px] flex items-center gap-[4px] border-t border-[#f0eadd] px-[10px] py-[8px]">
                  <button onClick={() => { setEditText(active_h.comment ?? ""); setEditing(true); }} className="rounded-[7px] px-[9px] py-[6px] text-[12px] font-medium text-[#4c443a] hover:bg-[#f1eadd]">
                    {active_h.comment ? "Edit" : "Add comment"}
                  </button>
                  {active_h.comment && (
                    <button onClick={deleteComment} className="rounded-[7px] px-[9px] py-[6px] text-[12px] font-medium text-[#8a8175] hover:bg-[#f1eadd]">Delete comment</button>
                  )}
                  <div className="flex-1" />
                  <button onClick={() => removeHighlight(active_h.id)} className="rounded-[7px] px-[9px] py-[6px] text-[12px] font-medium text-[#b4402a] hover:bg-[rgba(194,65,12,0.08)]">Delete highlight</button>
                </div>
              </>
            )}
          </div>
        </AnchoredPopover>
      )}

      {/* ===== ASK CLAUDE DIALOGUE ===== */}
      {ask && (
        <AnchoredPopover rect={ask.rect}>
          <div className="w-[384px] overflow-hidden rounded-[12px] border border-[#eadfce] bg-[#fdfcf9] shadow-[0_24px_60px_-22px_rgba(52,42,30,0.55)]">
            <div className="flex items-center justify-between px-[14px] pt-[11px] pb-[9px]">
              <div className="flex items-center gap-[7px]">
                <div className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] bg-[var(--accent)]"><ClaudeMark size={11} stroke="#fff" width={2.4} /></div>
                <span className="font-mono text-[10px] tracking-[0.13em] text-[#8a8175]">ASK CLAUDE</span>
              </div>
              <button onClick={closeAsk} className="text-[15px] leading-none text-[#b6ac9d] hover:text-[#8a8175]" aria-label="Close">×</button>
            </div>

            <div className="px-[14px]">
              <div className="line-clamp-2 rounded-r-[6px] border-l-2 border-[var(--accent)] bg-[rgba(194,65,12,0.055)] px-[11px] py-[7px] text-[12px] italic leading-[1.5] text-[#6b6357]">“{ask.anchor.quote}”</div>
            </div>

            {(askStatus !== "idle" || askAnswer) && (
              <div className="max-h-[220px] overflow-y-auto px-[14px] pt-[12px]">
                {askQuestion.trim() && (
                  <div className="mb-[9px] flex items-start gap-[8px]">
                    <div className="mt-[1px] flex h-[20px] w-[20px] flex-none items-center justify-center rounded-full bg-[#e7d9c4] text-[9px] font-semibold text-[#8a6e4c]">R</div>
                    <div className="text-[13.5px] font-medium leading-[1.5] text-[#2f2a24]">{askQuestion.trim()}</div>
                  </div>
                )}
                {askError ? (
                  <p className="text-[13px] leading-[1.6] text-[#b4402a]">{askError}</p>
                ) : (
                  <>
                    <p className="whitespace-pre-line text-[13.5px] leading-[1.62] text-[#38322b]">
                      {askAnswer}
                      {askStatus === "streaming" && <span className="ml-[2px] inline-block h-[13px] w-[2px] translate-y-[2px] animate-pulse bg-[var(--accent)]" />}
                    </p>
                    {askCitations.slice(0, 1).map((c, i) => (
                      <div key={i} className="mt-[10px] border-l-2 border-[#d9cfbe] py-[2px] pl-[11px]">
                        <div className="mb-[3px] font-mono text-[9.5px] tracking-[0.1em] text-[#a99e8d]">FROM THE DOCUMENT{c.start_page_number ? ` · p.${c.start_page_number}` : ""}</div>
                        <div className="line-clamp-3 text-[12px] italic leading-[1.55] text-[#6b6357]">“{cleanCite(c.cited_text)}”</div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            <div className="mt-[8px] flex items-center gap-[8px] border-t border-[#f0eadd] px-[14px] pt-[12px] pb-[13px]">
              <input
                value={askQuestion}
                onChange={(e) => setAskQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (askStatus === "done") openChat();
                    else submitAsk();
                  }
                }}
                placeholder={askStatus === "done" ? "Ask a follow-up…" : "Ask about this passage…"}
                readOnly={askStatus === "done"}
                autoFocus
                className="h-[34px] flex-1 rounded-[8px] border border-[#e7ded0] bg-white px-[11px] text-[12.5px] text-[#332e28] placeholder:text-[#ada294] focus:outline-none focus:ring-2 focus:ring-[rgba(194,65,12,0.15)]"
              />
              {askStatus === "done" ? (
                <button onClick={openChat} className="flex h-[34px] items-center gap-[5px] whitespace-nowrap rounded-[8px] bg-[var(--accent)] px-[13px] text-[12.5px] font-semibold text-white hover:brightness-105">
                  Open chat
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </button>
              ) : (
                <button onClick={submitAsk} disabled={!askQuestion.trim() || askStatus === "streaming"} className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[8px] bg-[var(--accent)] hover:brightness-105 disabled:bg-[#d8cdb9]" aria-label="Ask">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                </button>
              )}
            </div>
          </div>
        </AnchoredPopover>
      )}
    </div>
  );
}
