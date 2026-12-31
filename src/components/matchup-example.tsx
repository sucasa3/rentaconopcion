import { MatchupPhoto } from "./matchup-spotlight";
import { ConversationBrief } from "./conversation-brief";

export const sampleBriefs = {
  agent: {
    approach: "Compare the cost of adding a bedroom with the cost of moving nearby.",
    confirm:
      "Ask which matters more to Maya, staying on her street or having more space this year.",
    sample:
      "## Start with her priorities\nWhat would an extra room change for your family?\n## If she wants to stay\nOffer to share recent sales of similar homes with and without additions. Avoid assuming a renovation will pay for itself.\n## If she is open to moving\nAsk which neighborhoods she would consider before sending listings.",
  },
  lender: {
    approach: "Maya wants to understand how an addition could affect her monthly budget.",
    confirm:
      "Confirm the project estimate and her preferred payment range before comparing options.",
    sample:
      "## Start with the budget\nHow much of the project would you like to cover from savings?\n## What to verify\nCheck the current loan statement, contractor estimate and timeline with Maya. Estimated equity alone does not establish borrowing eligibility.\n## If she is still deciding\nOffer a cost comparison when she has written estimates.",
  },
};
export function MatchupExample({ role }: { role: "agent" | "lender" }) {
  const agent = role === "agent";
  return (
    <div className="mu-card mu-example">
      <MatchupPhoto
        name="Maya Brooks"
        address="Roswell, Georgia · Fictional example"
        score={agent ? 94 : 89}
        label={agent ? "Match score" : "Contact priority"}
        category={agent ? "Home plans" : "Mortgage review"}
      />
      <div className="mu-read">
        <section className="mu-section">
          <h3 className="mu-overline">Why now</h3>
          <p className="mu-lead">
            {agent
              ? "Maya needs another bedroom and wants to stay near her family."
              : "Maya asked about funding an addition while keeping her current mortgage."}
          </p>
        </section>
        <ConversationBrief id={role} {...sampleBriefs[role]} />
      </div>
    </div>
  );
}
