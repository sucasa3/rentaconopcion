import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import photo from "@/assets/home-hero-photo.jpg.asset.json";
import { MatchupExample } from "./matchup-example";
import { useLanguage } from "@/lib/i18n";
import type { PreviewKind } from "./professional-public";

const stories = {
  agent: {
    signals: [
      "Home value question",
      "More space needed",
      "Moving plans",
      "Estimated equity",
      "Ownership history",
      "Investment interest",
    ],
    title: "The sign in their yard has someone else’s name.",
    loss: "You helped them buy the house. Then a few years went by. By the time you heard they needed another bedroom, they’d already chosen a listing agent.",
    lead: "Remember the buyer who put the search on hold? A new moving date in your notes gives you a reason to ask what’s changed.",
    step: "Review Maya’s question about selling, then ask what she needs from her next home. One conversation could lead to a listing and a purchase.",
  },
  lender: {
    signals: [
      "Next purchase",
      "Down payment question",
      "Estimated equity",
      "Loan age",
      "Mortgage review",
      "Renovation plans",
    ],
    title: "You closed their first loan. Who gets the next one?",
    loss: "Your past borrower starts touring homes. By the time you hear about the move, another lender has already walked them through a purchase budget.",
    lead: "A lead who paused last year now has a lease ending in June. That timing can matter more than a change in rates.",
    step: "Check how Maya’s planned sale fits her purchase timeline. Ask whether she needs to sell first before you discuss a budget.",
  },
};
export function ProfessionalStory({
  role,
  start,
  links,
}: {
  role: PreviewKind;
  start: ReactNode;
  links: ReactNode;
}) {
  const { t } = useLanguage();
  const [paused, setPaused] = useState(false);
  const agent = role === "agent";
  const story = stories[role];
  const score = agent ? 94 : 89;
  return (
    <>
      <section className="sc-intro">
        <nav className="sc-switch" aria-label="Professional pages">
          <Link to="/agents" aria-current={agent ? "page" : undefined}>
            For Agents
          </Link>
          <Link to="/lenders" aria-current={!agent ? "page" : undefined}>
            For Lenders
          </Link>
        </nav>
        <div className="sc-layout">
          <div>
            <p className="pro-kicker">{t(agent ? "pub.agents.eyebrow" : "pub.lenders.eyebrow")}</p>
            <h1>
              {agent ? (
                <>
                  Your next listing <em>already knows</em> your name.
                </>
              ) : (
                <>
                  Your next loan <em>already closed</em> with you once.
                </>
              )}
            </h1>
            <p className="sc-copy">
              {t(agent ? "pub.agents.sub" : "pub.lenders.sub")}{" "}
              <strong>See who to call, why now and what to say.</strong>
            </p>
            <div className="sc-actions">
              {start}
              <a href="#matchup">
                Try a Matchup <ArrowRight size={16} />
              </a>
            </div>
            <p className="sc-small">
              {t(agent ? "pub.agents.microcopy" : "pub.lenders.microcopy")}
            </p>
            <div className="sc-links">{links}</div>
          </div>
          <div className="sc-property">
            <img src={photo.url} alt="" fetchPriority="high" />
            <div className="sc-score">
              <b style={{ background: "conic-gradient(#ef5729 " + score + "%,#dee5ee 0)" }}>
                <span>{score}</span>
              </b>
              <div>
                <small>{agent ? "Match score" : "Contact priority"}</small>Maya Brooks · Roswell
              </div>
            </div>
            <div className="sc-signal">
              <small>● &nbsp; Sample signal</small>
              <strong>
                {agent ? "“What could we sell for?”" : "“Can we buy before we sell?”"}
              </strong>
              {agent
                ? "Past buyer · Needs another bedroom"
                : "Past borrower · Planning a spring sale"}
            </div>
            <span>Fictional example</span>
          </div>
        </div>
      </section>
      <div className="sc-strip">
        <div>
          <div className="sc-track" style={{ animationPlayState: paused ? "paused" : "running" }}>
            {[0, 1].map((i) => (
              <div key={i} aria-hidden={i === 1}>
                {story.signals.map((s) => (
                  <span key={s}>{s}</span>
                ))}
              </div>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setPaused(!paused)}
          aria-label={paused ? "Play signals" : "Pause signals"}
        >
          {paused ? <Play size={16} /> : <Pause size={16} />}
        </button>
      </div>
      <section className="sc-layout sc-story" id="matchup">
        <div>
          <p className="pro-kicker">The missed opportunity</p>
          <h2>{story.title}</h2>
          <p className="sc-copy">{story.loss}</p>
          <h3>What SuCasa brings to the call</h3>
          <p className="sc-copy">{story.step}</p>
          <h3>And the lead that went quiet?</h3>
          <p className="sc-copy">{story.lead}</p>
          <a href="#solutions" className="pro-jump">
            Explore four signals <ArrowRight size={16} />
          </a>
          <p className="sc-small">
            Signals suggest questions to ask. They don’t predict a transaction
            {agent ? "." : " or determine loan eligibility."}
          </p>
        </div>
        <MatchupExample role={role} />
      </section>
    </>
  );
}
