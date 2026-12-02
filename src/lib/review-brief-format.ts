/**
 * Homeowner Review Brief — client-safe version stamp and safe text structure.
 *
 * The brief arrives as plain text with "## " headings and "- " bullets. It is
 * turned into plain data here and rendered as React text nodes, so nothing in
 * it is ever executed or inserted as HTML.
 */

/**
 * Bumped whenever the rules a brief must satisfy change. A brief carrying any
 * other version (or none) was written under older rules and is withheld.
 */
export const REVIEW_BRIEF_VERSION = 2;

export type BriefSpan = { text: string; bold: boolean };
export type BriefBlock =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; spans: BriefSpan[] }
  | { kind: "list"; ordered: boolean; items: BriefSpan[][] };

/** `**bold**` only; every other inline mark is dropped to plain text. */
export function briefSpans(line: string): BriefSpan[] {
  const out: BriefSpan[] = [];
  const clean = (t: string) => t.replace(/[*_`]+/g, "");
  let rest = line;
  for (;;) {
    const m = /\*\*(.+?)\*\*/.exec(rest);
    if (!m) break;
    const before = clean(rest.slice(0, m.index));
    if (before) out.push({ text: before, bold: false });
    const strong = clean(m[1] ?? "");
    if (strong) out.push({ text: strong, bold: true });
    rest = rest.slice(m.index + m[0].length);
  }
  const tail = clean(rest);
  if (tail) out.push({ text: tail, bold: false });
  return out;
}

export function parseBrief(text: string): BriefBlock[] {
  const blocks: BriefBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "paragraph", spans: briefSpans(para.join(" ")) });
    para = [];
  };
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      const title = briefSpans(heading[1] ?? "").map((s) => s.text).join("").trim();
      if (title) blocks.push({ kind: "heading", text: title });
      continue;
    }
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(line);
    const item = bullet ?? numbered;
    if (item) {
      flush();
      const ordered = !bullet;
      const last = blocks[blocks.length - 1];
      const spans = briefSpans(item[1] ?? "");
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(spans);
      else blocks.push({ kind: "list", ordered, items: [spans] });
      continue;
    }
    para.push(line);
  }
  flush();
  return blocks;
}
