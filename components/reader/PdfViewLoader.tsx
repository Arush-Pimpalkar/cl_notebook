"use client";

// Loads the react-pdf viewer client-only. pdf.js touches browser globals
// (DOMMatrix, canvas) at import time, so it must never run during SSR — hence
// next/dynamic with ssr:false, which is only allowed inside a client component.

import dynamic from "next/dynamic";

const PdfView = dynamic(() => import("./PdfView"), {
  ssr: false,
  loading: () => (
    <div className="mt-[60px] text-center font-mono text-[12px] text-[#a99e8d]">
      Loading document…
    </div>
  ),
});

export default function PdfViewLoader(props: { fileUrl: string; title?: string }) {
  return <PdfView {...props} />;
}
