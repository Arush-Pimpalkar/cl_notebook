import type { CSSProperties } from "react";
import type { DocumentKind, DocumentRow } from "@/shared/types";
import DocumentBody from "./DocumentBody";

/**
 * Reader screen — a faithful React/Tailwind recreation of Reader.dc.html
 * (the Claude Design handoff). Visuals match the mock; structure is idiomatic
 * React rather than a copy of the prototype's inline styles.
 *
 * With a `document`, it renders the real content on the left (PDF pages or the
 * reflowed reading view) and an empty work panel on the right. Without one, it
 * shows the design's sample content — the /reader preview. Live selection and
 * Claude calls (the sample popover/thread) get wired in next.
 */

const ACCENT = "#c2410c";

const KIND_LABEL: Record<DocumentKind, string> = {
  concept: "CONCEPT",
  paper: "PAPER",
  claude_response: "RESPONSE",
  pdf: "PDF",
};

// The Claude "sparkle" mark used in the popover + assistant messages.
function ClaudeMark({ size = 12, stroke = ACCENT, width = 2 }: { size?: number; stroke?: string; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2" />
    </svg>
  );
}

export default function ReaderScreen({ document: doc }: { document?: DocumentRow }) {
  const isSample = !doc;
  const title = doc?.title ?? "Low-Rank Kernel Projections for Efficient Self-Attention";
  const tag = doc ? KIND_LABEL[doc.kind] : "PAPER";

  return (
    <div
      className="flex h-screen w-full flex-col bg-[#efe9df] font-sans text-[#26221e]"
      style={{ "--accent": ACCENT } as CSSProperties}
    >
      {/* ===== TOP BAR ===== */}
      <header className="flex h-[58px] flex-none items-center gap-[14px] border-b border-[#e5dfd4] bg-[#f6f2ea] px-[18px]">
        <a href="/" className="flex h-[30px] w-[30px] items-center justify-center rounded-[8px] text-[#6f665b] hover:bg-[#ece5d8]" aria-label="Back to library">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
        </a>

        <div className="flex min-w-0 items-center gap-[10px]">
          <span className="rounded-[5px] bg-[rgba(194,65,12,0.10)] px-[7px] py-[3px] font-mono text-[10px] font-medium tracking-[0.12em] text-[var(--accent)]">{tag}</span>
          <span className="truncate text-[14.5px] font-semibold text-[#2c2721]">{title}</span>
        </div>

        <div className="flex-1" />

        {isSample && (
          <>
            <div className="flex items-center gap-[6px] font-mono text-[12px] text-[#8a8175]">
              <button className="cursor-pointer hover:text-[#514a41]">‹</button>
              <span className="text-[#514a41]">p.&nbsp;4</span>
              <span className="text-[#bcb2a3]">/&nbsp;14</span>
              <button className="cursor-pointer hover:text-[#514a41]">›</button>
            </div>
            <div className="mx-[4px] h-[22px] w-px bg-[#e2dbcf]" />
          </>
        )}

        <div className="flex items-center gap-[2px] text-[#6f665b]">
          <button className="cursor-pointer px-[6px] py-[5px] text-[11px] hover:text-[#2c2721]">A</button>
          <button className="cursor-pointer px-[6px] py-[5px] text-[15px] hover:text-[#2c2721]">A</button>
        </div>

        <div className="ml-[4px] flex h-[30px] w-[30px] items-center justify-center rounded-full text-[11px] font-semibold text-white" style={{ background: "linear-gradient(135deg,#d8c9b4,#b79a7c)" }}>R</div>
      </header>

      {/* ===== BODY ===== */}
      <div className="flex min-h-0 flex-1">
        {/* ---- LEFT: READER ---- */}
        <div className="rdr-scroll relative flex-1 overflow-y-auto bg-[#e9e3d7]">
          {doc ? (
            <DocumentBody document={doc} />
          ) : (
          <>
          <div className="relative mx-auto grid max-w-[1000px] grid-cols-[minmax(0,660px)] gap-[26px] px-[40px] pt-[44px] pb-[120px] xl:grid-cols-[minmax(0,660px)_232px]">
            {/* paper card */}
            <article className="rounded-[8px] border border-[#ece5d8] bg-[#fbf9f4] px-[60px] pt-[56px] pb-[64px] shadow-[0_12px_40px_-20px_rgba(52,42,30,0.35)]">
              <h1 className="mb-[16px] text-[26px] font-semibold leading-[1.28] tracking-[-0.01em] text-[#221e19]">Low-Rank Kernel Projections for Efficient Self-Attention</h1>
              <div className="mb-[3px] text-[13.5px] text-[#5f574d]">A.&nbsp;Rende &nbsp;·&nbsp; M.&nbsp;Osei &nbsp;·&nbsp; L.&nbsp;Fournier</div>
              <div className="mb-[30px] text-[12.5px] italic text-[#8a8175]">Institute for Sequence Modeling</div>

              {/* abstract */}
              <div className="mb-[34px] border-l-2 border-[var(--accent)] pl-[18px]">
                <div className="mb-[9px] font-mono text-[10px] tracking-[0.16em] text-[#a2988a]">ABSTRACT</div>
                <p className="m-0 text-[15px] leading-[1.68] text-[#3f382f]">
                  Self-attention scales quadratically with sequence length, dominating both compute and memory in long-context transformers. We show that the attention matrices of trained models are{" "}
                  <span className="rounded-[2px] bg-[rgba(194,65,12,0.16)] px-[1px] shadow-[0_-1px_0_rgba(194,65,12,0.55)_inset]">empirically close to low-rank</span>, and introduce a projection that approximates full attention at a fraction of the cost while keeping every token pair reachable.
                </p>
              </div>

              {/* section 1 */}
              <h2 className="mb-[14px] text-[19px] font-semibold text-[#2a251f]">1&nbsp;&nbsp;Introduction</h2>
              <p className="mb-[18px] text-[18px] leading-[1.72] text-[#332e28]">Transformer attention computes a similarity between every pair of tokens, an operation that grows with the square of the sequence length. For long documents this quickly becomes the bottleneck, and a large body of work has sought cheaper approximations without sacrificing quality.</p>
              <p className="mb-[18px] text-[18px] leading-[1.72] text-[#332e28]">
                Two families dominate. <span className="rounded-[2px] bg-[rgba(30,64,110,0.14)] px-[1px]">Sparse methods restrict which tokens may attend to one another</span>, fixing an interaction pattern ahead of time. Kernel and projection methods instead compress the representation, preserving global reach. We focus on the latter and ask how far a purely low-rank view can be pushed.
              </p>

              {/* equation */}
              <div className="mt-[26px] mb-[8px] flex items-center gap-[18px]">
                <div className="flex-1 text-center font-serif text-[19px] italic text-[#2c2721]">Â&nbsp;=&nbsp;softmax<span className="not-italic">(</span>&nbsp;(QW<sub>q</sub>)(KW<sub>k</sub>)<sup>⊤</sup>&nbsp;/&nbsp;√<span className="overline">r</span>&nbsp;<span className="not-italic">)</span>&nbsp;V</div>
                <div className="font-serif text-[15px] text-[#8a8175]">(1)</div>
              </div>
              <p className="mt-[2px] mb-[26px] text-center text-[13.5px] italic leading-[1.6] text-[#6b6357]">with&nbsp; W<sub>q</sub>,&nbsp;W<sub>k</sub>&nbsp;∈&nbsp;ℝ<sup>d×r</sup>&nbsp; and&nbsp; r&nbsp;≪&nbsp;d.</p>

              {/* section 2 */}
              <h2 className="mb-[14px] text-[19px] font-semibold text-[#2a251f]">2&nbsp;&nbsp;Method</h2>
              <p className="mb-[18px] text-[18px] leading-[1.72] text-[#332e28]">
                We project queries and keys into an <span className="font-medium text-[#2a251f]">r</span>-dimensional subspace before computing similarities, as in Eq.&nbsp;(1). Because{" "}
                <span className="rounded-[2px] bg-[rgba(194,65,12,0.24)] px-[1px] shadow-[0_1px_0_var(--accent)]">a rank-r projection recovers most of the signal at a fraction of the cost</span>, the approximation stays faithful while the cost of the score matrix drops from quadratic to linear in the sequence length.
              </p>

              {/* figure */}
              <div className="mt-[24px] mb-[10px] overflow-hidden rounded-[6px] border border-[#e7e0d2]">
                <div className="flex h-[184px] items-center justify-center" style={{ backgroundImage: "repeating-linear-gradient(45deg,#efe8db 0 11px,#e8e0d1 11px 22px)" }}>
                  <span className="font-mono text-[11px] tracking-[0.04em] text-[#a99e8d]">[ figure 1 — spectrum of attention singular values ]</span>
                </div>
              </div>
              <p className="mx-[2px] mt-[8px] mb-[24px] text-[12.5px] leading-[1.6] text-[#6b6357]"><span className="font-semibold text-[#3f382f]">Figure&nbsp;1.</span> Singular-value spectra averaged across layers. Effective rank sits well below the sequence length at every depth, motivating the projection in Eq.&nbsp;(1).</p>

              <p className="mb-[18px] text-[18px] leading-[1.72] text-[#332e28]">The projection matrices are learned jointly with the model and add negligible parameters. In practice we find that ranks between 32 and 64 suffice for context lengths up to 8k, with perplexity within one point of full attention.</p>
            </article>

            {/* gutter: margin comments */}
            <div className="hidden flex-col gap-[14px] pt-[150px] xl:flex">
              <div className="relative">
                <div className="absolute top-[16px] left-[-27px] h-px w-[20px] bg-[#d8cdb9]" />
                <div className="rounded-[8px] border border-[#ece4d4] bg-[#fbf9f4] px-[13px] py-[11px] shadow-[0_6px_20px_-14px_rgba(52,42,30,0.4)]">
                  <div className="mb-[6px] flex items-center gap-[7px]">
                    <div className="flex h-[19px] w-[19px] items-center justify-center rounded-full bg-[#e7d9c4] text-[9px] font-semibold text-[#8a6e4c]">R</div>
                    <span className="text-[12px] font-semibold text-[#4a4239]">You</span>
                    <span className="ml-auto text-[10.5px] text-[#a99e8d]">2h</span>
                  </div>
                  <div className="text-[12.5px] leading-[1.55] text-[#4c443a]">Is this the same trick as Performer, or is the projection learned rather than random?</div>
                </div>
              </div>
            </div>
          </div>

          {/* ===== SELECT-TO-ASK POPOVER ===== */}
          <div className="absolute top-[452px] left-[calc(50%-300px)] z-20 w-[384px]">
            <div className="absolute top-[-7px] left-[150px] h-[14px] w-[14px] rotate-45 border-t border-l border-[#eadfce] bg-[#fdfcf9]" />
            <div className="overflow-hidden rounded-[12px] border border-[#eadfce] bg-[#fdfcf9] shadow-[0_24px_60px_-22px_rgba(52,42,30,0.55)]">
              <div className="flex items-center justify-between px-[14px] pt-[11px] pb-[9px]">
                <div className="flex items-center gap-[7px]">
                  <div className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] bg-[var(--accent)]">
                    <ClaudeMark size={11} stroke="#fff" width={2.4} />
                  </div>
                  <span className="font-mono text-[10px] tracking-[0.13em] text-[#8a8175]">ASK CLAUDE</span>
                </div>
                <button className="cursor-pointer text-[15px] leading-none text-[#b6ac9d] hover:text-[#8a8175]">×</button>
              </div>

              <div className="px-[14px]">
                <div className="rounded-r-[6px] border-l-2 border-[var(--accent)] bg-[rgba(194,65,12,0.055)] px-[11px] py-[7px] text-[12px] italic leading-[1.5] text-[#6b6357]">“…a rank-r projection recovers most of the signal at a fraction of the cost…”</div>
              </div>

              <div className="flex items-start gap-[8px] px-[14px] pt-[12px] pb-[6px]">
                <div className="mt-[1px] flex h-[20px] w-[20px] flex-none items-center justify-center rounded-full bg-[#e7d9c4] text-[9px] font-semibold text-[#8a6e4c]">R</div>
                <div className="text-[13.5px] font-medium leading-[1.5] text-[#2f2a24]">Why low-rank instead of sparse attention?</div>
              </div>

              <div className="pt-[2px] pr-[14px] pb-[4px] pl-[42px]">
                <p className="m-0 text-[13.5px] leading-[1.62] text-[#38322b]">Trained attention matrices are close to low-rank, so a rank-<span className="italic">r</span> projection keeps most of the signal while cutting cost. Sparse patterns fix which tokens interact in advance and can miss content-dependent links; the projection keeps every pair reachable.</p>
              </div>

              <div className="mt-[8px] mr-[14px] ml-[42px] border-l-2 border-[#d9cfbe] py-[2px] pl-[11px]">
                <div className="mb-[3px] font-mono text-[9.5px] tracking-[0.1em] text-[#a99e8d]">FROM THE DOCUMENT · p.4</div>
                <div className="cursor-pointer text-[12px] italic leading-[1.55] text-[#6b6357] hover:text-[#4c443a]">“We observe an effective rank well below the sequence length at every layer, motivating a projection rather than a fixed sparsity mask.”</div>
              </div>

              <div className="mt-[6px] flex items-center gap-[8px] border-t border-[#f0eadd] px-[14px] pt-[12px] pb-[13px]">
                <div className="flex h-[34px] flex-1 items-center rounded-[8px] border border-[#e7ded0] bg-white px-[11px] text-[12.5px] text-[#ada294]">Ask a follow-up…</div>
                <button className="flex h-[34px] items-center gap-[5px] whitespace-nowrap rounded-[8px] bg-[var(--accent)] px-[13px] text-[12.5px] font-semibold text-white hover:brightness-105">
                  Open chat
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </button>
              </div>
            </div>
          </div>
          </>
          )}
        </div>

        {/* ---- RIGHT: WORK PANEL ---- */}
        <aside className="hidden w-[430px] flex-none flex-col border-l border-[#e5dfd4] bg-[#f6f2ea] lg:flex">
          {doc ? (
            <>
              {/* segmented header */}
              <div className="border-b border-[#ece5d8] px-[16px] pt-[14px] pb-[12px]">
                <div className="flex rounded-[9px] bg-[#ebe4d7] p-[3px]">
                  <div className="flex-1 rounded-[7px] bg-white py-[7px] text-center text-[12.5px] font-semibold text-[#2c2721] shadow-[0_1px_3px_rgba(52,42,30,0.08)]">Chat</div>
                  <div className="flex-1 cursor-pointer py-[7px] text-center text-[12.5px] font-medium text-[#8a8175]">Highlights&nbsp;<span className="font-mono text-[11px] text-[#a99e8d]">0</span></div>
                </div>
              </div>

              {/* empty state — real threads get wired next */}
              <div className="flex flex-1 flex-col items-center justify-center px-[28px] text-center">
                <div className="mb-[14px] flex h-[40px] w-[40px] items-center justify-center rounded-[11px] border border-[#e6dcc9] bg-[#efe7d8]">
                  <ClaudeMark size={17} width={1.8} />
                </div>
                <div className="mb-[6px] text-[13.5px] font-semibold text-[#4a4239]">Ask about this document</div>
                <p className="max-w-[248px] text-[12.5px] leading-[1.6] text-[#8a8175]">
                  Select any passage on the left, then choose{" "}
                  <span className="font-medium text-[#6f665b]">Ask Claude</span>. Your questions and answers appear here, grounded in the document.
                </p>
              </div>

              {/* composer — inert until select-to-ask is wired */}
              <div className="border-t border-[#ece5d8] bg-[#f6f2ea] px-[16px] pt-[12px] pb-[14px]">
                <div className="flex items-end gap-[8px] rounded-[12px] border border-[#e5dccd] bg-white py-[9px] pr-[10px] pl-[13px] opacity-70">
                  <div className="flex-1 py-[3px] text-[13px] leading-[1.5] text-[#ada294]">Select text to start a thread…</div>
                  <button disabled className="flex h-[30px] w-[30px] flex-none cursor-not-allowed items-center justify-center rounded-[8px] bg-[#d8cdb9]" aria-label="Send">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
                  </button>
                </div>
                <div className="mt-[9px] flex items-center gap-[10px] px-[2px]">
                  <div className="flex items-center gap-[5px]">
                    <span className="h-[6px] w-[6px] rounded-full bg-[#5a9e6a]" />
                    <span className="font-mono text-[10px] text-[#8a8175]">Document in context</span>
                  </div>
                  <div className="flex-1" />
                  <span className="font-mono text-[10px] text-[#a99e8d]">Sonnet 5</span>
                </div>
              </div>
            </>
          ) : (
          <>
          {/* segmented header */}
          <div className="border-b border-[#ece5d8] px-[16px] pt-[14px] pb-[12px]">
            <div className="flex rounded-[9px] bg-[#ebe4d7] p-[3px]">
              <div className="flex-1 rounded-[7px] bg-white py-[7px] text-center text-[12.5px] font-semibold text-[#2c2721] shadow-[0_1px_3px_rgba(52,42,30,0.08)]">Chat</div>
              <div className="flex-1 cursor-pointer py-[7px] text-center text-[12.5px] font-medium text-[#8a8175]">Highlights&nbsp;<span className="font-mono text-[11px] text-[#a99e8d]">3</span></div>
            </div>
          </div>

          {/* anchor chip */}
          <div className="px-[16px] pt-[14px]">
            <div className="flex items-start gap-[8px] rounded-[9px] border border-[#ece4d4] bg-[#fbf8f1] px-[11px] py-[9px]">
              <svg className="mt-[2px] flex-none" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>
              <div className="min-w-0">
                <div className="mb-[2px] font-mono text-[9.5px] tracking-[0.1em] text-[#a99e8d]">THREAD ANCHOR · p.4</div>
                <div className="text-[12px] italic leading-[1.45] text-[#5f574d]">“a rank-r projection recovers most of the signal…”</div>
              </div>
            </div>
          </div>

          {/* messages */}
          <div className="rdr-scroll flex-1 overflow-y-auto px-[16px] pt-[18px] pb-[8px]">
            {/* user */}
            <div className="mb-[16px] flex justify-end">
              <div className="max-w-[80%] rounded-[13px_13px_4px_13px] bg-[var(--accent)] px-[13px] py-[9px] text-[13px] leading-[1.55] text-white">Why low-rank instead of sparse attention?</div>
            </div>

            {/* assistant + citation */}
            <div className="mb-[20px] flex gap-[9px]">
              <div className="mt-[2px] flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[6px] border border-[#e6dcc9] bg-[#efe7d8]"><ClaudeMark /></div>
              <div className="min-w-0">
                <p className="mb-[9px] text-[13.5px] leading-[1.64] text-[#332e28]">The authors argue attention matrices are empirically close to low-rank, so a rank-<span className="italic">r</span> projection recovers most of the signal cheaply. Sparse patterns fix the interaction structure ahead of time and can miss content-dependent links, whereas the projection keeps every token pair reachable.</p>
                <div className="cursor-pointer rounded-r-[7px] border-l-2 border-[var(--accent)] bg-[rgba(194,65,12,0.05)] px-[11px] py-[8px]">
                  <div className="mb-[4px] flex items-center gap-[6px]">
                    <span className="font-mono text-[9.5px] tracking-[0.09em] text-[var(--accent)]">CITED · p.4</span>
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17L17 7M9 7h8v8" /></svg>
                  </div>
                  <div className="text-[12px] italic leading-[1.55] text-[#6b6357]">“We observe an effective rank well below the sequence length at every layer.”</div>
                </div>
              </div>
            </div>

            {/* user */}
            <div className="mb-[16px] flex justify-end">
              <div className="max-w-[80%] rounded-[13px_13px_4px_13px] bg-[var(--accent)] px-[13px] py-[9px] text-[13px] leading-[1.55] text-white">Does that hurt long-range dependencies?</div>
            </div>

            {/* assistant + outside-doc label */}
            <div className="mb-[14px] flex gap-[9px]">
              <div className="mt-[2px] flex h-[22px] w-[22px] flex-none items-center justify-center rounded-[6px] border border-[#e6dcc9] bg-[#efe7d8]"><ClaudeMark /></div>
              <div className="min-w-0">
                <p className="mb-[10px] text-[13.5px] leading-[1.64] text-[#332e28]">The paper doesn’t directly measure long-range retention — its evaluation reports perplexity and throughput, not distance-resolved accuracy. So the document can’t answer this on its own.</p>
                <div className="rounded-[9px] border border-[#ece3d2] bg-[#f4efe5] px-[11px] py-[9px]">
                  <div className="mb-[5px] flex items-center gap-[6px]">
                    <span className="h-[6px] w-[6px] rounded-full bg-[#b58a3c]" />
                    <span className="font-mono text-[9.5px] tracking-[0.09em] text-[#9a7d45]">OUTSIDE THE DOCUMENT</span>
                  </div>
                  <p className="m-0 text-[12.5px] leading-[1.58] text-[#5c5346]">In related work, low-rank truncation can attenuate very long-range signals, since small-magnitude distant interactions are the first discarded. Worth verifying against the paper’s own ablations.</p>
                </div>
              </div>
            </div>
          </div>

          {/* composer */}
          <div className="border-t border-[#ece5d8] bg-[#f6f2ea] px-[16px] pt-[12px] pb-[14px]">
            <div className="flex items-end gap-[8px] rounded-[12px] border border-[#e5dccd] bg-white py-[9px] pr-[10px] pl-[13px]">
              <div className="flex-1 py-[3px] text-[13px] leading-[1.5] text-[#ada294]">Ask a follow-up…</div>
              <button className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-[8px] bg-[var(--accent)] hover:brightness-105" aria-label="Send">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
              </button>
            </div>
            <div className="mt-[9px] flex items-center gap-[10px] px-[2px]">
              <div className="flex items-center gap-[5px]">
                <span className="h-[6px] w-[6px] rounded-full bg-[#5a9e6a]" />
                <span className="font-mono text-[10px] text-[#8a8175]">Document in context · cached</span>
              </div>
              <div className="flex-1" />
              <span className="font-mono text-[10px] text-[#a99e8d]">Sonnet 4.6</span>
            </div>
          </div>
          </>
          )}
        </aside>
      </div>
    </div>
  );
}
