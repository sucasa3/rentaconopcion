import { parseBrief, type BriefSpan } from "@/lib/review-brief-format";

/** Renders the brief as plain text nodes — headings, bullets and bold only. */
export function ReviewBrief({ text, unavailable }: { text: string | null | undefined; unavailable: string }) {
  if (!text) return <p className="mt-3 text-sm text-muted-foreground">{unavailable}</p>;
  const spans = (parts: BriefSpan[]) => parts.map((s, i) => s.bold ? <strong key={i} className="font-semibold text-foreground">{s.text}</strong> : <span key={i}>{s.text}</span>);
  return (
    <div data-testid="review-brief" className="mt-3 min-w-0 space-y-2 break-words border-l-2 border-intelligence-accent pl-4 text-sm leading-relaxed text-text-secondary">
      {parseBrief(text).map((block, i) => {
        if (block.kind === "heading") return <h5 key={i} className="pt-2 text-sm font-semibold text-foreground first:pt-0">{block.text}</h5>;
        if (block.kind === "paragraph") return <p key={i}>{spans(block.spans)}</p>;
        const List = block.ordered ? "ol" : "ul";
        return <List key={i} className={`${block.ordered ? "list-decimal" : "list-disc"} space-y-1 pl-5`}>{block.items.map((item, j) => <li key={j}>{spans(item)}</li>)}</List>;
      })}
    </div>
  );
}
