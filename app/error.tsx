"use client";

// App-wide error boundary — a calm fallback instead of a crash (§10.5).

import Link from "next/link";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex h-screen flex-col items-center justify-center bg-stone-50 px-6 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-100 text-2xl">😕</div>
      <h1 className="text-xl font-semibold text-stone-800">Something went wrong</h1>
      <p className="mt-2 max-w-sm leading-relaxed text-stone-500">
        That page hit a snag. You can try again, or head back to your library.
      </p>
      <div className="mt-6 flex items-center gap-3">
        <button
          onClick={reset}
          className="rounded-lg bg-orange-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-orange-800"
        >
          Try again
        </button>
        <Link href="/" className="rounded-lg px-4 py-2 text-sm font-medium text-stone-600 hover:text-stone-800">
          Back to library
        </Link>
      </div>
    </div>
  );
}
