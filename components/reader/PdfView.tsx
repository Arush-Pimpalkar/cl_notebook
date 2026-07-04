"use client";

// Real PDF pages rendered with react-pdf / pdf.js (CLAUDE.md §3). The pdf.js
// text layer is enabled so selection, highlighting, and text-quote anchoring
// work on the true text — not on pixels.
//
// The worker is served from /public (copied from pdfjs-dist at the same version)
// so it loads same-origin without depending on bundler asset handling. If
// pdfjs-dist is upgraded, re-copy build/pdf.worker.min.mjs into public/.

import { useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

const PAGE_MAX_WIDTH = 720;

export default function PdfView({ fileUrl }: { fileUrl: string; title?: string }) {
  const [numPages, setNumPages] = useState(0);
  const [width, setWidth] = useState(PAGE_MAX_WIDTH);
  const [failed, setFailed] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Size pages to the available column width (up to the max), responsively.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () =>
      setWidth(Math.max(280, Math.min(PAGE_MAX_WIDTH, el.clientWidth - 80)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const message = (text: string) => (
    <div className="mt-[60px] font-mono text-[12px] text-[#a99e8d]">{text}</div>
  );

  return (
    <div
      ref={wrapRef}
      className="mx-auto flex min-h-full max-w-[840px] flex-col items-center gap-[22px] px-[40px] pt-[44px] pb-[120px]"
    >
      {failed ? (
        message("Could not load this PDF.")
      ) : (
        <Document
          file={fileUrl}
          onLoadSuccess={({ numPages }) => setNumPages(numPages)}
          onLoadError={() => setFailed(true)}
          loading={message("Loading document…")}
          error={message("Could not load this PDF.")}
          className="flex flex-col items-center gap-[22px]"
        >
          {Array.from({ length: numPages }, (_, i) => (
            <div
              key={i}
              className="overflow-hidden rounded-[6px] border border-[#ece5d8] bg-white shadow-[0_12px_40px_-20px_rgba(52,42,30,0.35)]"
            >
              <Page
                pageNumber={i + 1}
                width={width}
                renderAnnotationLayer={false}
                renderTextLayer
              />
            </div>
          ))}
        </Document>
      )}
    </div>
  );
}
