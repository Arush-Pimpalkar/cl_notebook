import { listDocuments } from "@/server/db";
import AddDocument from "@/components/AddDocument";
import LibraryList from "@/components/LibraryList";

// Reads the DB per request — render dynamically, not at build time.
export const dynamic = "force-dynamic";

export default function Home() {
  const documents = listDocuments();

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center justify-between border-b border-stone-200 bg-white/70 px-6 py-3 backdrop-blur">
        <div className="flex items-baseline gap-3">
          <h1 className="text-lg font-semibold tracking-tight text-stone-800">
            cl-notebook
          </h1>
          <span className="text-sm text-stone-400">read deeply, with Claude</span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left — the document (source of truth) */}
        <section className="min-w-0 flex-1 overflow-y-auto border-r border-stone-200 bg-white">
          <div className="mx-auto w-full max-w-xl px-8 py-10">
            <h2 className="text-xl font-semibold text-stone-800">
              Add a document
            </h2>
            <p className="mt-1 mb-5 text-sm leading-relaxed text-stone-500">
              Upload a PDF or paste a concept, paper, or Claude response. It opens
              in the reader, where you highlight, comment, and ask questions —
              answered from the document.
            </p>

            <AddDocument />

            <div className="mt-10">
              <h3 className="mb-3 text-xs font-medium uppercase tracking-wide text-stone-400">
                Your library
              </h3>
              <LibraryList documents={documents} />
            </div>
          </div>
        </section>

        {/* Right — work panel (notes + open chat threads). Slide-over on narrow screens (§2). */}
        <aside className="hidden w-[38%] max-w-md shrink-0 flex-col bg-stone-50 lg:flex">
          <div className="border-b border-stone-200 px-5 py-3">
            <h2 className="text-sm font-medium text-stone-600">Work panel</h2>
          </div>
          <div className="flex flex-1 items-center justify-center p-6 text-center">
            <p className="text-sm leading-relaxed text-stone-400">
              Open a document to start highlighting, taking notes,
              <br />
              and asking Claude — it all lives here.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
