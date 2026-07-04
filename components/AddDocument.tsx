"use client";

// Add-document flow for the home library: paste text (concept / paper / Claude
// response) or upload a PDF. Posts to /api/documents, then opens the reader.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { DocumentRow, DocumentKind } from "@/shared/types";

type Mode = "text" | "pdf";

const KIND_OPTIONS: { value: Exclude<DocumentKind, "pdf">; label: string }[] = [
  { value: "concept", label: "Concept" },
  { value: "paper", label: "Paper" },
  { value: "claude_response", label: "Claude response" },
];

export default function AddDocument() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("text");
  const [kind, setKind] = useState<Exclude<DocumentKind, "pdf">>("concept");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function open(doc: DocumentRow) {
    // Full navigation so server components re-read the DB.
    router.push(`/d/${doc.id}`);
  }

  async function submitText() {
    if (!content.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, kind, title: title.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Could not save the document.");
      open(data as DocumentRow);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  async function submitPdf(file: File) {
    if (busy) return;
    if (file.type && file.type !== "application/pdf") {
      setError("Only PDF files are supported.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      if (title.trim()) form.append("title", title.trim());
      const res = await fetch("/api/documents", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Could not upload the PDF.");
      open(data as DocumentRow);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      {/* mode toggle */}
      <div className="mb-4 inline-flex rounded-lg bg-stone-100 p-1 text-sm">
        {(["text", "pdf"] as Mode[]).map((m) => (
          <button
            key={m}
            onClick={() => {
              setMode(m);
              setError(null);
            }}
            className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
              mode === m
                ? "bg-white text-stone-800 shadow-sm"
                : "text-stone-500 hover:text-stone-700"
            }`}
          >
            {m === "text" ? "Paste text" : "Upload PDF"}
          </button>
        ))}
      </div>

      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title (optional)"
        className="mb-3 w-full rounded-lg border border-stone-200 px-3 py-2 text-sm text-stone-800 placeholder:text-stone-400 focus:border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-100"
      />

      {mode === "text" ? (
        <>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {KIND_OPTIONS.map((k) => (
              <button
                key={k.value}
                onClick={() => setKind(k.value)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  kind === k.value
                    ? "border-orange-200 bg-orange-50 text-orange-700"
                    : "border-stone-200 text-stone-500 hover:border-stone-300"
                }`}
              >
                {k.label}
              </button>
            ))}
          </div>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Paste a concept, a paper's text, or a Claude response…"
            rows={7}
            className="mb-3 w-full resize-y rounded-lg border border-stone-200 px-3 py-2.5 text-sm leading-relaxed text-stone-800 placeholder:text-stone-400 focus:border-stone-300 focus:outline-none focus:ring-2 focus:ring-orange-100"
          />
          <div className="flex items-center justify-between">
            <span className="text-xs text-stone-400">
              {content.trim().length.toLocaleString("en-US")} characters
            </span>
            <button
              onClick={submitText}
              disabled={!content.trim() || busy}
              className="rounded-lg bg-orange-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-orange-800 disabled:cursor-not-allowed disabled:bg-stone-300"
            >
              {busy ? "Opening…" : "Open in reader"}
            </button>
          </div>
        </>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) submitPdf(file);
          }}
          onClick={() => fileInput.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
            dragging
              ? "border-orange-300 bg-orange-50"
              : "border-stone-200 hover:border-stone-300 hover:bg-stone-50"
          }`}
        >
          <div className="mb-2 text-2xl">{busy ? "⏳" : "📄"}</div>
          <div className="text-sm font-medium text-stone-700">
            {busy ? "Uploading…" : "Drop a PDF here, or click to choose"}
          </div>
          <div className="mt-1 text-xs text-stone-400">Up to 32 MB · 100 pages</div>
          <input
            ref={fileInput}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) submitPdf(file);
            }}
          />
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}
