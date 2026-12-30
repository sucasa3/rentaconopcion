/** Role-specific presentation of canonical Matchup opportunity signals.
 * No scoring, identity matching, paid lookups or contact authorization occurs here.
 * The underlying opportunity category must come from the existing engine.
 */
import type { OpportunityCategory } from "./opportunities";

export type MatchupAudience = "agent" | "lender";
export type MatchupAction = { label: string; question: string };

const ACTIONS: Record<MatchupAudience, Partial<Record<OpportunityCategory, MatchupAction>>> = {
  agent: {
    move_up: { label: "Potential move-up conversation", question: "Are you thinking about staying in your home or making a move in the next few years?" },
    market_timing: { label: "Home plans check-in", question: "Have your plans for the home changed recently?" },
    recent_purchase: { label: "Post-purchase check-in", question: "How is settling in going, and is there anything you need help with?" },
    equity: { label: "Home equity planning conversation", question: "Would a current home value and equity review help with your plans?" },
    home_condition: { label: "Home improvement check-in", question: "Are you considering any repairs or improvements?" },
    investment: { label: "Investment goals conversation", question: "Are you interested in discussing any future property investments?" },
  },
  lender: {
    refinance_review: { label: "Mortgage review", question: "Is your current mortgage information still accurate, and would you like to review options and costs?" },
    mortgage_review: { label: "Mortgage check-in", question: "Has anything changed with your mortgage or financing goals?" },
    heloc: { label: "Home equity financing conversation", question: "Are you considering any projects or expenses you would like to discuss financing for?" },
    equity: { label: "Equity review", question: "Would you like to review your current loan balance and estimated equity?" },
    recent_purchase: { label: "Post-purchase check-in", question: "How is settling in going, and do you have any financing questions?" },
    move_up: { label: "Next-home planning", question: "Are you considering another home purchase, and would a financing review help?" },
  },
};

const FALLBACK: Record<MatchupAudience, MatchupAction> = {
  agent: { label: "Homeowner check-in", question: "Is the information we have about your home current, and have your plans changed?" },
  lender: { label: "Financing check-in", question: "Is your current mortgage information accurate, and would a review be helpful?" },
};

/** A conversation prompt, not a claim of intent, qualification, or permission to contact. */
export function matchupActionFor(audience: MatchupAudience, category: OpportunityCategory): MatchupAction {
  return ACTIONS[audience][category] ?? FALLBACK[audience];
}
