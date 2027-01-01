import { useState, type ReactNode } from "react";
import { Plus, House, Handshake } from "lucide-react";
import { OpportunityReport } from "./opportunity-report";
import type { PreviewKind } from "./professional-public";
import { grossValue } from "@/lib/transaction-value";

const examples = {
  agent: [
    [
      "Home value reviews",
      9,
      "Offer a current price comparison. Ask what the homeowner would like to know about their options.",
    ],
    [
      "Move-up conversations",
      6,
      "Check the purchase date and estimated equity, then ask whether the home still fits.",
    ],
    [
      "Permit activity",
      3,
      "Confirm what was completed before factoring improvements into a market analysis.",
    ],
    [
      "Recent purchases",
      2,
      "Offer a first-year home check-in and ask about local services they still need.",
    ],
  ],
  lender: [
    [
      "Mortgage reviews",
      8,
      "Check the loan statement, remaining term and payment goals before discussing costs.",
    ],
    [
      "Equity conversations",
      5,
      "Verify the loan balance and current value before estimating possible sale proceeds.",
    ],
    [
      "Plans and timing",
      4,
      "Ask about a target date and whether the homeowner would need to sell before buying.",
    ],
    [
      "Other signals",
      2,
      "Check what prompted each review and confirm the facts before suggesting next steps.",
    ],
  ],
} as const;

export function DiscoveryExample({ role, start }: { role: PreviewKind; start: ReactNode }) {
  const agent = role === "agent";
  return (
    <section className="sc-layout sc-discover" id="discovery">
      <div>
        <p className="pro-kicker">SuCasa Discovery</p>
        <h2>What’s hiding in your database?</h2>
        <ol>
          {[
            [
              "Bring your own list",
              "Start with past clients and leads. Include property addresses so SuCasa can look for a match.",
            ],
            [
              "See the evidence",
              agent
                ? "Review available property records, ownership history and estimated equity. See which contacts deserve a closer look."
                : "Review mortgage age, recorded rates and equity estimates where available. See how many contacts have a reason for review.",
            ],
            [
              "Pick your first conversation",
              agent
                ? "Open a ranked result, check the facts and choose a question. Return to Today for your next Matchup."
                : "Open an unlocked result, verify the details and prepare a question. Return to Today for your next Matchup.",
            ],
          ].map(([title, body], i) => (
            <li key={title}>
              <b>0{i + 1}</b>
              <div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="sc-actions">{start}<a href="#matchup">Try a Matchup ↓</a></div>
      </div>
      <OpportunityReport
        sample
        groups={examples[role].map(([label, count, blurb]) => ({ label, count, blurb }))}
        scope="Illustrative contacts grouped by one primary reason each. Actual results depend on available records and permissions."
        target="solutions"
      />
    </section>
  );
}

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});
function TransactionValue({ agent }: { agent: boolean }) {
  const [amount, setAmount] = useState(agent ? "450000" : "375000");
  const [rate, setRate] = useState("");
  const [deals, setDeals] = useState("1");
  const total = grossValue(amount, rate, deals, agent ? "percent" : "bps");
  return (
    <section className="sc-value">
      <div className="sc-layout">
        <div>
          <p className="pro-kicker">Run your numbers</p>
          <h2>What would one more {agent ? "closing" : "funded loan"} mean to you?</h2>
          <p className="sc-copy">
            Enter your own compensation assumptions. Try a different{" "}
            {agent ? "sale price" : "loan amount"} or deal count to compare scenarios.
          </p>
        </div>
        <div className="sc-calc">
          <label>
            {agent ? "Sale price ($)" : "Loan amount ($)"}
            <input
              type="number"
              min="1"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label>
            {agent ? "Your compensation (%)" : "Your compensation (basis points)"}
            <input
              type="number"
              step="any"
              min="0"
              max={agent ? 100 : 10000}
              inputMode="decimal"
              placeholder="Enter your rate"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </label>
          <label>
            {agent ? "Closings" : "Funded loans"}
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={deals}
              onChange={(e) => setDeals(e.target.value)}
            />
          </label>
          <output aria-live="polite">
            {total === null ? (
              rate ? (
                "Check the amount, rate and whole deal count."
              ) : (
                "Enter a rate to see gross compensation."
              )
            ) : (
              <>
                <span>Illustrative gross compensation</span>
                <strong>{money.format(total)}</strong>
              </>
            )}
          </output>
          <small>
            Before splits, expenses and taxes.{" "}
            {agent ? "Commissions are negotiable." : "100 basis points equals 1%."} This calculation
            doesn’t predict earnings or transactions. Inputs stay on this page.
          </small>
        </div>
      </div>
    </section>
  );
}

export function ProfessionalBenefits({ role }: { role: PreviewKind }) {
  const agent = role === "agent";
  const questions = [
    [
      "Do I have to replace my CRM?",
      "No. Start with a list exported from your CRM. SuCasa helps you prioritize your next conversation. You can keep managing relationships in your existing system.",
    ],
    [
      "What if I only have a name and phone number?",
      "An address helps match a home. A saved contact without a matched property won’t automatically have property or mortgage signals. Review unmatched rows after upload.",
    ],
    [
      "Will uploading my list contact anyone?",
      "No. Discovery reviews your list. You decide whether to reach out, subject to homeowner permissions and contact preferences.",
    ],
    [
      agent
        ? "Does a high score mean someone will sell?"
        : "Does a review mean a borrower qualifies?",
      agent
        ? "A score helps prioritize a review. A homeowner with equity may prefer to stay. Confirm their goals before suggesting a move."
        : "No. Verify the loan, current costs and borrower goals. An equity estimate is neither an appraisal nor a credit decision.",
    ],
    [
      "What can I try for free?",
      agent
        ? "Start with up to 100 free Home Profiles. No credit card required."
        : "Try Discovery with up to 100 contacts. You can review the summary and unlocked examples. Full access depends on your plan.",
    ],
  ];
  return (
    <>
      <TransactionValue agent={agent} />
      <section className="sc-layout sc-benefits">
        <div>
          <House aria-hidden />
          <h2>Give them a reason to stay connected.</h2>
          <p>
            Invite homeowners to use their own Home Profile between transactions. They can organize
            home records, plan maintenance and review available home value information.
          </p>
        </div>
        <div>
          <Handshake aria-hidden />
          <h2>
            {agent
              ? "Bring in a lender when your client asks."
              : "Work with agents while keeping each book private."}
          </h2>
          <p>
            {agent
              ? "Keep the home search and market conversation with you. When financing questions come up, let the homeowner decide whether to connect with a lender."
              : "Support the agents you work with through homeowner invitations and permission-based introductions. Each professional keeps control of their own client list."}
          </p>
        </div>
      </section>
      <section className="sc-layout sc-faq">
        <div>
          <p className="pro-kicker">Before you upload</p>
          <h2>Good questions to ask.</h2>
        </div>
        <div>
          {questions.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={18} aria-hidden />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
