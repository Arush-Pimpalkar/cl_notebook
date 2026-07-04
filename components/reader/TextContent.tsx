// Reflowed reading view for text documents (concept / paper / pasted Claude
// response), rendered in the design's paper card. Presentational and free of
// state, so it works inside the static reader and the interactive one alike.

export type Block =
  | { type: "h1" | "h2" | "h3" | "p"; text: string }
  | { type: "ul"; items: string[] };

// A deliberately small markdown-ish parser: headings (#/##/###), bullet lists
// (- or *), everything else a paragraph. Not a full markdown engine — enough
// for concepts and pasted text to read cleanly.
export function parseBlocks(content: string): Block[] {
  return content
    .split(/\n{2,}/)
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((chunk): Block => {
      const h = /^(#{1,3})\s+(.*)$/.exec(chunk);
      if (h) {
        const level = h[1].length;
        return { type: (["h1", "h2", "h3"] as const)[level - 1], text: h[2].trim() };
      }
      const lines = chunk.split("\n");
      if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
        return { type: "ul", items: lines.map((l) => l.replace(/^\s*[-*]\s+/, "").trim()) };
      }
      return { type: "p", text: chunk };
    });
}

export default function TextContent({ title, content }: { title: string; content: string }) {
  const blocks = parseBlocks(content);

  return (
    <div className="mx-auto max-w-[1000px] px-[40px] pt-[44px] pb-[120px]">
      <article className="mx-auto max-w-[720px] rounded-[8px] border border-[#ece5d8] bg-[#fbf9f4] px-[60px] pt-[56px] pb-[64px] shadow-[0_12px_40px_-20px_rgba(52,42,30,0.35)]">
        <h1 className="mb-[26px] text-[26px] font-semibold leading-[1.28] tracking-[-0.01em] text-[#221e19]">
          {title}
        </h1>
        {blocks.length === 0 ? (
          <p className="text-[15px] italic leading-[1.68] text-[#8a8175]">This document is empty.</p>
        ) : (
          blocks.map((b, i) => <BlockView key={i} block={b} />)
        )}
      </article>
    </div>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "h1":
      return <h2 className="mt-[34px] mb-[14px] text-[21px] font-semibold text-[#2a251f]">{block.text}</h2>;
    case "h2":
      return <h2 className="mt-[30px] mb-[14px] text-[19px] font-semibold text-[#2a251f]">{block.text}</h2>;
    case "h3":
      return <h3 className="mt-[24px] mb-[10px] text-[16px] font-semibold text-[#3a342c]">{block.text}</h3>;
    case "ul":
      return (
        <ul className="mb-[18px] list-disc space-y-[6px] pl-[24px] text-[18px] leading-[1.72] text-[#332e28]">
          {block.items.map((it, i) => (
            <li key={i}>{it}</li>
          ))}
        </ul>
      );
    case "p":
      return (
        <p className="mb-[18px] whitespace-pre-line text-[18px] leading-[1.72] text-[#332e28]">{block.text}</p>
      );
  }
}
