// Friendly 404 — also shown when a document id no longer exists (§10.5).

import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex h-screen flex-col items-center justify-center bg-stone-50 px-6 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-100 text-2xl">📄</div>
      <h1 className="text-xl font-semibold text-stone-800">This document isn&rsquo;t here</h1>
      <p className="mt-2 max-w-sm leading-relaxed text-stone-500">
        It may have been deleted, or the link is off. Your other documents are safe in your library.
      </p>
      <Link
        href="/"
        className="mt-6 rounded-lg bg-orange-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-orange-800"
      >
        Back to library
      </Link>
    </div>
  );
}
