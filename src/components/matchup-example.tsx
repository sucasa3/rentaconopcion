import { MatchupPhoto } from "./matchup-spotlight";
import { ConversationBrief } from "./conversation-brief";

export const sampleBriefs = {
  agent: {
    approach: "One move could mean a listing and a purchase.",
    confirm: "Ask whether staying in the school district matters more than adding space right away.",
    sample: "## Start with her plans\nWould you consider a larger home nearby, or would you prefer to add on?\n## If she wants to move\nOffer a pricing review of her current home and a short list of larger homes in the same district.\n## If she wants to stay\nOffer recent comparable sales to help her evaluate the addition.",
  },
  lender: {
    approach: "The sale of Maya’s current home could help fund her next purchase.",
    confirm: "Check whether she needs the sale proceeds before she can close on another home.",
    sample: "## Start with the timing\nWould you like to sell first, or are you hoping to buy before you move out?\n## Verify the numbers\nAsk for a current payoff statement and review estimated selling costs. Estimated equity alone cannot establish buying power.\n## Next step\nOffer to review a purchase budget based on her preferred payment and verified funds.",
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
        category={agent ? "Possible sale & purchase" : "Potential purchase loan"}
      />
      <div className="mu-read">
        <section className="mu-section">
          <h3 className="mu-overline">Why now</h3>
          <p className="mu-lead">
            {agent
              ? "Maya asked what her home could sell for and whether she could buy a four-bedroom nearby."
              : "Maya plans to sell this spring and buy a larger home before school starts."}
          </p>
        </section>
        <ConversationBrief id={role} {...sampleBriefs[role]} />
      </div>
    </div>
  );
}
