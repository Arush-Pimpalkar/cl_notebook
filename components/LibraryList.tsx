"use client";

// The home library list with a per-document delete (with confirm). Deleting
// removes the document and everything under it.

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DocumentKind, DocumentRow } from "@/shared/types";

const KIND_LABEL: Record<DocumentKind, string> = {
  concept: "Concept",
  paper: "Paper",
  claude_response: "Claude response",
  pdf: "PDF",
};

export default function LibraryList({ documents }: { documents: DocumentRow[] }) {
  const router = useRouter();
  const [items, setItems] = useState(documents);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  async function del(id: string) {
    setItems((prev) => prev.filter((d) => d.id !== id));
    setConfirmId(null);
    try {
      await fetch(`/api/documents/${id}`, { method: "DELETE" });
      router.refresh();
    } catch {
      /* optimistic; ignore */
    }
  }

  if (items.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-stone-200 px-4 py-8 text-center text-sm text-stone-400">
        Nothing here yet. Add your first document above.
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {items.map((d) => (
        <li key={d.id} className="group relative">
          <Link
            href={`/d/${d.id}`}
            className="block rounded-xl border border-stone-200 px-4 py-3 pr-14 transition-colors hover:border-stone-300 hover:bg-stone-50"
          >
            <div className="font-medium text-stone-800">{d.title}</div>
            <div className="mt-0.5 text-xs text-stone-400">
              {KIND_LABEL[d.kind]} ·{" "}
              {new Date(d.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            </div>
          </Link>

          {confirmId === d.id ? (
            <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
              <button onClick={() => del(d.id)} className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700">
                Delete
              </button>
              <button onClick={() => setConfirmId(null)} className="rounded-md px-2 py-1 text-xs text-stone-500 hover:text-stone-700">
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmId(d.id)}
              aria-label="Delete document"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-300 opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              </svg>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
