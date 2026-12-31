import { useRef, useState } from "react";
import { Sparkles, ChevronDown } from "lucide-react";
import { ReviewBrief } from "./review-brief";

type Result = { brief: string; ai: boolean };
export type BriefPlan = {
  id: string;
  approach?: string;
  confirm?: string;
} & ({ prepare: () => Promise<Result>; sample?: never } | { sample: string; prepare?: never });

// Mounted for one set of authorized facts only. No persistence or automatic requests.
export function ConversationBrief({ approach, confirm, prepare, sample }: BriefPlan) {
  const [result, setResult] = useState<Result>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  async function generate() {
    if (!prepare || pending.current) return;
    pending.current = true;
    setOpen(true);
    setBusy(true);
    setFailed(false);
    setResult(undefined);
    try {
      const next = await prepare();
      if (!next.brief.trim()) throw new Error("Empty brief");
      setResult(next);
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="mu-section">
      <div className="mu-brief">
        <h3 className="mu-overline">
          <Sparkles size={16} aria-hidden /> SuCasa AI briefing
        </h3>
        {approach && <p className="mu-approach">{approach}</p>}
        {confirm && <p className="mu-confirm">{confirm}</p>}
        <button
          type="button"
          aria-expanded={open}
          disabled={busy}
          onClick={() => (sample || result ? setOpen(!open) : void generate())}
        >
          {busy
            ? "Preparing your brief…"
            : open && result
              ? "Hide briefing"
              : failed
                ? "Try again"
                : open
                  ? "Hide example"
                  : sample
                    ? "See sample briefing"
                    : result
                      ? "Show briefing"
                      : "Prepare me for this conversation"}
          <ChevronDown size={16} />
        </button>
        <div aria-live="polite">
          {failed && <p>Brief unavailable. You can still review the saved details above.</p>}
          {open && (sample || result) && (
            <>
              <small>
                {sample
                  ? "Fictional example"
                  : result?.ai
                    ? "AI-assisted · Verify before outreach"
                    : "Based on saved records · AI unavailable"}
              </small>
              <ReviewBrief text={sample ?? result?.brief} unavailable="Brief unavailable." />
              {prepare && (
                <button type="button" onClick={generate}>
                  Refresh briefing
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
