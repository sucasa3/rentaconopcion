/** Role-specific presentation of canonical Matchup opportunity signals.
 * No scoring, identity matching, paid lookups or contact authorization occurs here.
 * The underlying opportunity category must come from the existing engine.
 */
import { OPPORTUNITY_CATEGORIES, type OpportunityCategory } from "./opportunities";

export type MatchupAudience = "agent" | "lender";
export type MatchupAction = { label: string; question: string };

type LocalizedAction = Record<"en" | "es", MatchupAction>;

const ACTIONS: Record<MatchupAudience, Partial<Record<OpportunityCategory, LocalizedAction>>> = {
  agent: {
    move_up: {
      en: {
        label: "Potential move-up conversation",
        question:
          "Are you thinking about staying in your home or making a move in the next few years?",
      },
      es: {
        label: "Planes de mudanza",
        question: "¿Piensas quedarte en tu casa o mudarte en los próximos años?",
      },
    },
    market_timing: {
      en: {
        label: "Home plans check-in",
        question: "Have your plans for the home changed recently?",
      },
      es: {
        label: "Planes para tu casa",
        question: "¿Han cambiado tus planes para la casa últimamente?",
      },
    },
    recent_purchase: {
      en: {
        label: "Post-purchase check-in",
        question: "How is settling in going, and is there anything you need help with?",
      },
      es: {
        label: "Después de la compra",
        question: "¿Cómo te estás adaptando a tu nueva casa? ¿Necesitas ayuda con algo?",
      },
    },
    equity: {
      en: {
        label: "Home equity planning conversation",
        question: "Would a current home value and equity review help with your plans?",
      },
      es: {
        label: "Planificación patrimonial",
        question: "¿Te ayudaría revisar el valor actual de tu casa y tu capital acumulado?",
      },
    },
    permit_activity: {
      en: {label:"Project check-in",question:"Is there a project I can help you plan or evaluate?"},
      es: {label:"Consulta sobre proyectos",question:"¿Hay algún proyecto que pueda ayudarte a planificar o evaluar?"},
    },
    home_condition: {
      en: {
        label: "Home improvement check-in",
        question: "Are you considering any repairs or improvements?",
      },
      es: {
        label: "Mejoras en el hogar",
        question: "¿Estás pensando en hacer reparaciones o mejoras?",
      },
    },
    investment: {
      en: {
        label: "Investment goals conversation",
        question: "Are you interested in discussing any future property investments?",
      },
      es: {
        label: "Objetivos de inversión",
        question: "¿Te gustaría hablar sobre futuras inversiones inmobiliarias?",
      },
    },
  },
  lender: {
    refinance_review: {
      en: {
        label: "Mortgage review",
        question:
          "Is your current mortgage information still accurate, and would you like to review options and costs?",
      },
      es: {
        label: "Revisión de la hipoteca",
        question:
          "¿Siguen vigentes los datos de tu hipoteca? ¿Te gustaría revisar opciones y costos?",
      },
    },
    mortgage_review: {
      en: {
        label: "Mortgage check-in",
        question: "Has anything changed with your mortgage or financing goals?",
      },
      es: {
        label: "Seguimiento hipotecario",
        question: "¿Ha cambiado algo en tu hipoteca o en tus metas de financiamiento?",
      },
    },
    heloc: {
      en: {
        label: "Home equity financing conversation",
        question:
          "Are you considering any projects or expenses you would like to discuss financing for?",
      },
      es: {
        label: "Financiamiento con el capital de tu vivienda",
        question:
          "¿Tienes algún proyecto o gasto para el que quieras explorar opciones de financiamiento?",
      },
    },
    equity: {
      en: {
        label: "Equity review",
        question: "Would you like to review your current loan balance and estimated equity?",
      },
      es: {
        label: "Revisión del capital acumulado",
        question:
          "¿Te gustaría revisar el saldo de tu préstamo y el capital estimado de tu vivienda?",
      },
    },
    recent_purchase: {
      en: {
        label: "Post-purchase check-in",
        question: "How is settling in going, and do you have any financing questions?",
      },
      es: {
        label: "Después de la compra",
        question:
          "¿Cómo te estás adaptando a tu nueva casa? ¿Tienes dudas sobre el financiamiento?",
      },
    },
    move_up: {
      en: {
        label: "Next-home planning",
        question: "Are you considering another home purchase, and would a financing review help?",
      },
      es: {
        label: "Planificación de tu próxima compra",
        question:
          "¿Piensas comprar otra casa? ¿Te ayudaría revisar las opciones de financiamiento?",
      },
    },
  },
};

const FALLBACK: Record<MatchupAudience, LocalizedAction> = {
  agent: {
    en: {
      label: "Homeowner check-in",
      question: "Is the information we have about your home current, and have your plans changed?",
    },
    es: {
      label: "Seguimiento de tu vivienda",
      question: "¿Están al día los datos de tu casa? ¿Han cambiado tus planes?",
    },
  },
  lender: {
    en: {
      label: "Financing check-in",
      question: "Is your current mortgage information accurate, and would a review be helpful?",
    },
    es: {
      label: "Seguimiento del financiamiento",
      question: "¿Están al día los datos de tu hipoteca? ¿Te ayudaría revisarlos?",
    },
  },
};

/** A conversation prompt, not a claim of intent, qualification, or permission to contact. */
export function matchupActionFor(
  audience: MatchupAudience,
  category: OpportunityCategory,
  language: "en" | "es" = "en",
): MatchupAction {
  return (ACTIONS[audience][category] ?? FALLBACK[audience])[language];
}

// Only use the current, evidence-filtered review. The saved Discovery category
// can predate a change in consent or a downgrade to a mortgage checkup.
const lenderTopics: Partial<Record<import("./lender-access").ReviewType, OpportunityCategory>> = {
  equity_review: "equity",
  equity_milestone: "equity",
  home_equity_conversation: "heloc",
  mortgage_checkup: "mortgage_review",
  refinance_review: "refinance_review",
  move_planning: "move_up",
  recent_purchase: "recent_purchase",
};

export function lenderTopic(review: import("./lender-access").ReviewType | undefined) {
  return review ? (lenderTopics[review] ?? null) : null;
}

export function agentTopic(category: string, channels: { available: boolean }[] | null) {
  return channels?.some((c) => c.available)
    ? (OPPORTUNITY_CATEGORIES.find((key) => key === category) ?? null)
    : null;
}
