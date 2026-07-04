// Static (non-interactive) renderer used by the /reader sample preview path.
// The real, interactive reader is ReaderWorkspace. PDFs render as true pages;
// text documents get the reflowed reading view.

import type { DocumentRow } from "@/shared/types";
import PdfViewLoader from "./PdfViewLoader";
import TextContent from "./TextContent";

export default function DocumentBody({ document: doc }: { document: DocumentRow }) {
  if (doc.source === "pdf_file") {
    return <PdfViewLoader fileUrl={`/api/documents/${doc.id}/file`} title={doc.title} />;
  }
  return <TextContent title={doc.title} content={doc.content ?? ""} />;
}
