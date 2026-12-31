import { MatchupPhoto } from "./matchup-spotlight";
import { ConversationBrief } from "./conversation-brief";

export const sampleBriefs = {
  agent: {
    approach: "One move could mean a listing and a purchase.",
    confirm: "Ask how well the home still fits before assuming Maya wants more room.",
    sample: "## Start with her plans\nHow is the house working for you these days? Would a current value review help?\n## If she wants to move\nOffer a pricing review of her current home and a short list of larger homes nearby.\n## If she wants to stay\nOffer recent comparable sales to help her evaluate the addition.",
  },
  lender: {
    approach: "If Maya is considering a move, a sale could help fund her next purchase.",
    confirm: "Check whether she needs the sale proceeds before she can close on another home.",
    sample: "## Start with the timing\nHave your plans for the home changed? If a move is on your mind, would a financing review help?\n## Verify the numbers\nAsk for a current payoff statement and review estimated selling costs. Estimated equity alone cannot establish buying power.\n## Next step\nOffer to review a purchase budget based on her preferred payment and verified funds.",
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
              ? "Maya bought a two-bedroom home 10 years ago. Her estimated equity is $250,000."
              : "Maya has owned her home for 10 years. Her estimated equity is $250,000 on a modeled value of $625,000."}
          </p>
        </section>
        <ConversationBrief id={role} {...sampleBriefs[role]} />
      </div>
    </div>
  );
}
