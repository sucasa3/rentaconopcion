import { useState, useRef, type ReactNode } from "react";
import { ArrowDown, Check, Copy } from "lucide-react";
import { ConversationBrief, type BriefPlan } from "./conversation-brief";
import photo from "@/assets/home-hero-photo.jpg.asset.json";
import { formatLtvPct, formatRatePct } from "@/lib/format-loan";
import { toast } from "sonner";
import "./matchup-spotlight.css";

type Snapshot = {
  // Already-authorized whole dollars. Never fill in a missing amount.
  value?: number | null;
  equity?: number | null;
  balance?: number | null;
  ltv?: number | null;
  rate?: number | null;
  loanAge?: number | null;
  purchase?: string | null;
  lastContact?: string | null;
  inferred?: boolean;
  history?: { year: number; equity: number }[];
  withheld?: string | null;
  loanEstimate?: boolean;
};

type Props = {
  name: string;
  address: string | null;
  score: number | null;
  category: string;
  label: string;
  why: string;
  signals: string[];
  snapshot: Snapshot;
  plan?: BriefPlan;
  lastConversation?: string | null;
  activity?: ReactNode;
  opener?: string | null;
  direct?: string;
  onLater?: () => void;
  children: ReactNode;
};

export function MatchupHeading({ greeting }: { greeting: string }) {
  return (
    <header className="mu-heading">
      <p className="mu-overline">
        {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}{" "}
        · Your daily Matchup
      </p>
      <h1>
        {greeting}.<br />
        One homeowner <em>deserves</em> your attention today.
      </h1>
      <p className="mu-intro">
        Start with one conversation. Review the property details and relationship history behind
        today’s pick. <strong>See why now, what to say, and what to do next.</strong>
      </p>
    </header>
  );
}

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
function dateLabel(value?: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function EquityJourney({ points }: { points: NonNullable<Snapshot["history"]> }) {
  if (
    points.length < 2 ||
    points.some(
      (p, i) =>
        !Number.isFinite(p.equity) ||
        !Number.isInteger(p.year) ||
        (i > 0 && p.year <= points[i - 1].year),
    )
  )
    return null;
  const values = points.map((p) => p.equity);
  const low = Math.min(...values),
    range = Math.max(...values) - low;
  const coords = points.map((p) => ({
    x: 6 + (308 * (p.year - points[0].year)) / (points[points.length - 1].year - points[0].year),
    y: range ? 69 - (57 * (p.equity - low)) / range : 40,
  }));
  const line = coords.map((p) => p.x + "," + p.y).join(" ");
  return (
    <figure className="mu-chart">
      <figcaption>Equity journey</figcaption>
      <svg
        viewBox="0 0 320 98"
        role="img"
        aria-label={points.map((p) => p.year + " " + dollars.format(p.equity)).join(", ")}
      >
        <polygon points={"6,79 " + line + " 314,79"} fill="#fee5db" />
        <polyline points={line} stroke="#e64f23" strokeWidth="2" fill="none" />
        {coords.map(({ x, y }, i) => (
          <circle key={x} cx={x} cy={y} r="3" stroke="#102744" fill="white">
            <title>{dollars.format(points[i].equity)}</title>
          </circle>
        ))}
        <text x="4" y="94">
          {points[0].year}
        </text>
        <text x="316" y="94" textAnchor="end">
          {points[points.length - 1].year}
        </text>
      </svg>
    </figure>
  );
}
function SnapshotPanel({ facts: f }: { facts: Snapshot }) {
  const equity = f.withheld ? null : f.equity;
  const pct =
    equity != null &&
    equity >= 0 &&
    f.value != null &&
    f.value > 0 &&
    equity <= f.value &&
    !f.inferred
      ? Math.round((100 * equity) / f.value)
      : null;
  const items = [
    [
      f.loanEstimate ? "Est. value · loan model" : "Est. value",
      f.value != null ? dollars.format(f.value) : null,
    ],
    ["Est. balance", f.balance != null ? dollars.format(f.balance) : null],
    ["Est. LTV", f.withheld ? null : formatLtvPct(f.ltv)],
    ["Rate on file", formatRatePct(f.rate)],
    ["Loan age", f.loanAge != null ? f.loanAge + " yrs" : null],
  ].filter(([, v]) => v != null);
  const events = [
    ["Purchase on record", dateLabel(f.purchase)],
    ["Last contact", dateLabel(f.lastContact)],
  ].filter(([, v]) => v);
  if (!items.length && !events.length && equity == null && !f.withheld) return null;
  return (
    <section className="mu-section">
      <h3 className="mu-overline">{equity != null ? "Estimated equity" : "On record"}</h3>
      {equity != null && (
        <>
          <div className="mu-money">{dollars.format(equity)}</div>
          {f.inferred ? (
            <p>Full value shown because no active loan was found. Confirm with the homeowner.</p>
          ) : (
            pct != null && (
              <>
                <div className="mu-bar">
                  <span style={{ width: pct + "%" }} />
                </div>
                <small>{pct}% of estimated home value · Not an appraisal</small>
              </>
            )
          )}
        </>
      )}
      {f.withheld && <p>{f.withheld}</p>}
      {items.length > 0 && (
        <dl>
          {items.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {equity != null && !f.inferred && f.history && <EquityJourney points={f.history} />}
      {events.length > 0 && (
        <ul className="mu-events">
          {events.map(([k, v]) => (
            <li key={k}>
              <b>{v}</b> {k}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function MatchupSpotlight({
  name,
  address,
  score,
  category,
  label,
  why,
  signals,
  snapshot,
  plan,
  lastConversation,
  activity,
  opener,
  direct,
  onLater,
  children,
}: Props) {
  const [short, setShort] = useState(false);
  const [copied, setCopied] = useState(false);
  const message = short && direct ? direct : opener;
  const steps = useRef<HTMLHeadingElement>(null);
  const seen = new Set<string>();
  function unique(value?: string | null) {
    const key = value
      ?.trim()
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[.!?]+$/, "");
    if (!key || seen.has(key)) return;
    seen.add(key);
    return value?.trim();
  }
  unique(why);
  unique(category);
  const note = unique(lastConversation);
  const approach = unique(plan?.approach);
  const confirm = unique(plan?.confirm);
  const reasons = signals.map(unique).filter(Boolean);

  return (
    <section className="mu-card" id="today-matchup" aria-label="Today's matchup">
      <MatchupPhoto {...{ name, address, score, label, category }} />
      <div className="mu-read">
        <section className="mu-section">
          <h3 className="mu-overline">Why now</h3>
          <p className="mu-lead">{why}</p>
          {reasons.length > 0 && (
            <ul className="mu-signals">
              {reasons.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
          {note && (
            <p className="mu-note">
              <strong>Last conversation</strong> {note}
            </p>
          )}
          {activity}
        </section>
        {plan && (
          <ConversationBrief
            key={JSON.stringify([
              plan.id,
              why,
              signals,
              snapshot,
              lastConversation,
              plan.approach,
              plan.confirm,
              opener,
              direct,
            ])}
            {...plan}
            approach={approach}
            confirm={confirm}
          />
        )}
        <SnapshotPanel facts={snapshot} />
        {message && (
          <section className="mu-section">
            <div className="mu-tools">
              <h3 className="mu-overline">What to say</h3>
              {direct && direct !== opener && (
                <div className="mu-tones">
                  {["Warm", "Direct"].map((label, i) => (
                    <button
                      type="button"
                      key={label}
                      aria-pressed={short === Boolean(i)}
                      onClick={() => {
                        setShort(Boolean(i));
                        setCopied(false);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <blockquote>{message}</blockquote>
          </section>
        )}
        <div className="mu-section space-y-3">
          <h3 ref={steps} tabIndex={-1} className="mu-overline">
            Next steps
          </h3>
          {children}
        </div>
        {message && (
          <div className="mu-actions">
            <button
              type="button"
              className="mu-jump"
              onClick={() => {
                steps.current?.focus({ preventScroll: true });
                steps.current?.scrollIntoView({ block: "center" });
              }}
            >
              Actions
            </button>
            <button
              type="button"
              className="mu-copy"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(message);
                  setCopied(true);
                } catch {
                  toast.error("Select the message above and copy it manually.");
                }
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy opener"}
            </button>
            {onLater && (
              <button
                type="button"
                onClick={onLater}
                title="Show the next homeowner without changing priority"
              >
                <ArrowDown />
                Next
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export function MatchupPhoto({
  name,
  address,
  score,
  label,
  category,
}: Pick<Props, "name" | "address" | "score" | "label" | "category">) {
  return (
    <div className="mu-visual">
      <img
        src={photo.url}
        alt=""
        onError={(e) => {
          e.currentTarget.hidden = true;
        }}
      />
      <div className="mu-top">
        <span className="mu-badge">
          <span aria-hidden="true" />
          Today’s Matchup
        </span>
        {score != null && score > 0 && score <= 100 && (
          <div
            className="mu-score"
            title="Priority for review only. Not a prediction or a credit score."
          >
            <span style={{ background: "conic-gradient(#ff693c " + score + "%,#ffffff45 0)" }} />
            <div>
              <b>{Math.round(score)}</b>
              {label}
            </div>
          </div>
        )}
      </div>
      <div className="mu-person">
        <small>Illustrative photo</small>
        <h2>{name}</h2>
        {address && <p>{address}</p>}
        <span>{category}</span>
      </div>
    </div>
  );
}
