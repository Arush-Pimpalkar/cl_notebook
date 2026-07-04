// Text-quote anchoring (CLAUDE.md §4.3 / W3C Web Annotation). A highlight is
// stored as its exact `quote` plus a little `prefix`/`suffix` context, never as
// pixel or DOM offsets — those drift on re-render, reflow, and font load. On
// reload we re-find the quote in the live text layer, using prefix/suffix to
// pick the right occurrence when the quote repeats.
//
// Everything here works against a root element's rendered text, so it applies
// to the reflowed text view now and (later) to a PDF page's text layer.

export interface TextAnchor {
  quote: string;
  prefix: string;
  suffix: string;
}

const CONTEXT = 32; // characters of context captured on each side

function textNodesUnder(root: Node): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  while ((n = walker.nextNode())) nodes.push(n as Text);
  return nodes;
}

/** Concatenated text of the root, in the same order used for offset math. */
export function getFullText(root: HTMLElement): string {
  return textNodesUnder(root)
    .map((n) => n.textContent ?? "")
    .join("");
}

/** Character offsets of a DOM Range within the root's full text (text-node boundaries only). */
function rangeToOffsets(root: HTMLElement, range: Range): { start: number; end: number } | null {
  const nodes = textNodesUnder(root);
  let start = -1;
  let end = -1;
  let acc = 0;
  for (const node of nodes) {
    if (node === range.startContainer) start = acc + range.startOffset;
    if (node === range.endContainer) end = acc + range.endOffset;
    acc += (node.textContent ?? "").length;
  }
  if (start < 0 || end < 0 || end <= start) return null;
  return { start, end };
}

/** Build a DOM Range from character offsets within the root's full text. */
export function offsetsToRange(root: HTMLElement, start: number, end: number): Range | null {
  const nodes = textNodesUnder(root);
  const range = document.createRange();
  let acc = 0;
  let started = false;
  let ended = false;
  for (const node of nodes) {
    const len = (node.textContent ?? "").length;
    if (!started && start <= acc + len) {
      range.setStart(node, Math.max(0, start - acc));
      started = true;
    }
    if (started && end <= acc + len) {
      range.setEnd(node, Math.max(0, end - acc));
      ended = true;
      break;
    }
    acc += len;
  }
  return started && ended ? range : null;
}

/** Turn the current user selection (a Range) into a portable text-quote anchor. */
export function anchorFromRange(root: HTMLElement, range: Range): TextAnchor | null {
  const off = rangeToOffsets(root, range);
  if (!off) return null;
  const full = getFullText(root);
  const quote = full.slice(off.start, off.end);
  if (!quote.trim()) return null;
  return {
    quote,
    prefix: full.slice(Math.max(0, off.start - CONTEXT), off.start),
    suffix: full.slice(off.end, Math.min(full.length, off.end + CONTEXT)),
  };
}

function commonSuffixLen(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

function commonPrefixLen(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * Re-find an anchor in the current text and return its DOM Range, or null if the
 * quote is no longer present. When the quote appears more than once, the
 * occurrence whose surrounding text best matches prefix/suffix wins.
 */
export function findAnchorRange(root: HTMLElement, anchor: TextAnchor): Range | null {
  const full = getFullText(root);
  const { quote, prefix, suffix } = anchor;
  if (!quote) return null;

  let best = -1;
  let bestScore = -1;
  let from = 0;
  for (;;) {
    const idx = full.indexOf(quote, from);
    if (idx === -1) break;
    const pre = full.slice(Math.max(0, idx - prefix.length), idx);
    const suf = full.slice(idx + quote.length, idx + quote.length + suffix.length);
    const score = commonSuffixLen(pre, prefix) + commonPrefixLen(suf, suffix);
    if (score > bestScore) {
      bestScore = score;
      best = idx;
    }
    from = idx + 1;
  }
  if (best === -1) return null;
  return offsetsToRange(root, best, best + quote.length);
}
