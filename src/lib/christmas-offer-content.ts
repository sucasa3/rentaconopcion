import type { Language } from "@/lib/i18n";

/** Text with optional accent-coloured parts: [text, accented?]. */
export type RichText = ReadonlyArray<readonly [string, boolean?]>;
type Point = { title: string; body: string };

export type OfferContent = {
  eyebrow: string;
  headline: RichText;
  intro: string;
  primaryCta: string;
  sampleCta: string;
  receive: { title: string; points: Point[]; demoNote: string; phoneAlt: string };
  agents: { title: RichText; points: Point[]; imageAlt: string };
  setup: { title: string; steps: Point[]; imageAlt: string };
  /** Package terms. Left out when no approved terms exist for the audience. */
  included?: { title: string; items: Point[]; details?: string[] };
  /** Benefits for the office. Shown right after the hero for lenders, after setup for closing firms. */
  office?: { title: string; points: Point[] };
  closing: { title: string; body: string };
  heroAlt: string;
};

export type OfferAudience = "lender" | "closing";

export const OFFER_CONTACT_EMAIL = "neil@sucasa.com";
export const OFFER_CONTACT_LINE = "Neil Terc — neil@sucasa.com · 678-485-3054";

export const OFFER_EMAIL_SUBJECT: Record<OfferAudience, string> = {
  lender: "Branch walkthrough request — SuCasa 2027 homeowner planning for past borrowers",
  closing: "Campaign walkthrough request — SuCasa 2027 homeowner planning for a closing firm",
};

export function offerMailto(audience: OfferAudience): string {
  return `mailto:${OFFER_CONTACT_EMAIL}?subject=${encodeURIComponent(OFFER_EMAIL_SUBJECT[audience])}`;
}

const receiveEn: Point[] = [
  { title: "Home records in one place", body: "documents, reports and service history, organized and easy to find." },
  { title: "Help staying on top of maintenance", body: "inspection items and routine upkeep become tasks with reminders, so the closing report stops sitting in a drawer." },
  { title: "English and Spanish", body: "the invitation and the Home Profile work in both languages, and each homeowner picks theirs." },
  { title: "The homeowner stays in control", body: "nothing is shared with a lender or agent without their permission." },
];
const receiveEs: Point[] = [
  { title: "Los documentos de la casa en un solo lugar", body: "documentos, informes e historial de servicios, organizados y fáciles de encontrar." },
  { title: "Ayuda para estar al día con el mantenimiento", body: "los puntos de la inspección y el cuidado de rutina se convierten en tareas con recordatorios, para que el informe del cierre no se quede en un cajón." },
  { title: "Inglés y español", body: "la invitación y el Perfil del Hogar funcionan en ambos idiomas, y cada propietario elige el suyo." },
  { title: "El propietario mantiene el control", body: "nada se comparte con un prestamista o agente sin su permiso." },
];

const lenderEn: OfferContent = {
  eyebrow: "Homeowner planning for 2027",
  headline: [["Help your past borrowers plan their "], ["next chapter", true], [" in 2027."]],
  intro: "Give past borrowers a Home Profile from your branch to understand their home, confirm system updates, set priorities, and plan what comes next.",
  office: {
    title: "For your branch",
    points: [
      { title: "Reconnect with past borrowers.", body: "" },
      { title: "See who to call and why (select packages).", body: "" },
      { title: "Invite as many agent partners as you like.", body: "" },
    ],
  },
  primaryCta: "Request a branch walkthrough",
  sampleCta: "View a sample home report",
  receive: { title: "What your homeowners receive", points: receiveEn, demoNote: "Fictional demo", phoneAlt: "SuCasa Home Profile on a phone, shown with fictional demo information" },
  agents: {
    title: [["Plus: ", true], ["a thank-you your agent partners can pass on"]],
    points: [
      { title: "Agents can give it to their clients too", body: "an agent partner can offer the same Home Profile to their own past clients as their thank-you." },
    ],
    imageAlt: "A real estate agent laughing with a couple while showing them a phone",
  },
  setup: {
    title: "SuCasa handles the setup",
    steps: [
      { title: "Share one spreadsheet", body: "Names, email addresses and property addresses for the past borrowers you want to invite." },
      { title: "Review and approve the invitation", body: "SuCasa prepares the English and Spanish invitation in your team’s name. Nothing is sent until you approve it." },
      { title: "Homeowners choose", body: "Each homeowner decides whether to activate their Home Profile." },
    ],
    imageAlt: "Three colleagues reviewing something together at a desk",
  },
  included: {
    title: "What’s included for your branch",
    items: [
      { title: "1", body: "branch" },
      { title: "Up to 2", body: "staff users" },
      { title: "500–2,500", body: "homeowner activations, depending on your package" },
    ],
    details: [
      "Select packages include a one-time review of up to 100 borrower records with known property addresses.",
      "Each agent organization uses its own free SuCasa allowance of up to 100 Home Profiles.",
    ],
  },
  closing: { title: "Ready to help your past borrowers plan for 2027?", body: "We’ll walk through your list together and handle the setup for you." },
  heroAlt: "A family arriving home at their front door at dusk",
};

const lenderEs: OfferContent = {
  eyebrow: "Planificación del hogar para 2027",
  headline: [["Ayude a sus clientes anteriores a planificar su "], ["próxima etapa", true], [" en 2027."]],
  intro: "Deles a sus clientes anteriores un Perfil del Hogar de su sucursal para entender su casa, confirmar las actualizaciones de sus sistemas, definir prioridades y planificar lo que viene.",
  office: {
    title: "Para su sucursal",
    points: [
      { title: "Retome el contacto con sus clientes anteriores.", body: "" },
      { title: "Sepa a quién llamar y por qué (según el paquete).", body: "" },
      { title: "Invite a tantos agentes aliados como desee.", body: "" },
    ],
  },
  primaryCta: "Solicitar una demostración para la sucursal",
  sampleCta: "Ver un informe de hogar de muestra",
  receive: { title: "Lo que reciben sus propietarios", points: receiveEs, demoNote: "Demostración ficticia", phoneAlt: "Perfil del Hogar de SuCasa en un teléfono, con información ficticia de demostración" },
  agents: {
    title: [["Además: ", true], ["un agradecimiento que sus agentes aliados pueden compartir"]],
    points: [
      { title: "Los agentes también pueden ofrecerlo", body: "un agente aliado puede ofrecer el mismo Perfil del Hogar a sus propios clientes anteriores como agradecimiento." },
    ],
    imageAlt: "Una agente inmobiliaria ríe con una pareja mientras les muestra un teléfono",
  },
  setup: {
    title: "SuCasa se encarga de la puesta en marcha",
    steps: [
      { title: "Comparta una hoja de cálculo", body: "Nombres, correos electrónicos y direcciones de las propiedades de los clientes anteriores que quiere invitar." },
      { title: "Revise y apruebe la invitación", body: "SuCasa prepara la invitación en inglés y español a nombre de su equipo. Nada se envía hasta que usted la apruebe." },
      { title: "Los propietarios deciden", body: "Cada propietario decide si activa su Perfil del Hogar." },
    ],
    imageAlt: "Tres colegas revisando algo juntos en un escritorio",
  },
  included: {
    title: "Lo que incluye para su sucursal",
    items: [
      { title: "1", body: "sucursal" },
      { title: "Hasta 2", body: "usuarios del personal" },
      { title: "Entre 500 y 2,500", body: "activaciones de Perfiles del Hogar, según el paquete" },
    ],
    details: [
      "Algunos paquetes incluyen una revisión única de hasta 100 expedientes de prestatarios con dirección de propiedad conocida.",
      "Cada organización de agentes usa su propio cupo gratuito de SuCasa de hasta 100 Perfiles del Hogar.",
    ],
  },
  closing: { title: "¿Listo para ayudar a sus clientes anteriores a planificar 2027?", body: "Revisaremos su lista juntos y nos encargaremos de la puesta en marcha." },
  heroAlt: "Una familia llega a la puerta de su casa al atardecer",
};

const closingEn: OfferContent = {
  ...lenderEn,
  eyebrow: "Homeowner planning for 2027",
  headline: [["Give your past clients a "], ["clearer picture", true], [" of their home in 2027."]],
  intro: "Give past clients a Home Profile from your firm to understand their home, confirm system updates, set priorities, and plan what comes next.",
  primaryCta: "Request a campaign walkthrough",
  office: {
    title: "For your office",
    points: [
      { title: "Give past clients a Home Profile they can use all year.", body: "" },
      { title: "Invite agent partners to share it with their clients.", body: "" },
      { title: "Send SuCasa one homeowner list.", body: "" },
    ],
  },
  receive: { ...lenderEn.receive, title: "What your buyers receive" },
  agents: {
    title: [["Optional: ", true], ["agents can take part too"]],
    points: [
      { title: "Agent participation is up to you", body: "the Home Profile invitation works on its own, and you can also invite the agents from your closings to take part." },
      { title: "Agents can give it to their clients too", body: "an agent can offer the same Home Profile to their own past clients as their thank-you." },
      { title: "Agents join through SuCasa’s standard free account", body: "each agent signs up directly with SuCasa, on the same terms as everyone else. Your firm buys no agent seats." },
    ],
    imageAlt: lenderEn.agents.imageAlt,
  },
  setup: {
    ...lenderEn.setup,
    steps: [
      { title: "Share one spreadsheet", body: "Names, email addresses and property addresses for the past buyers you want to invite." },
      { title: "Review and approve the invitation", body: "SuCasa prepares the English and Spanish invitation in your firm’s name. Nothing is sent until you approve it." },
      { title: "Homeowners choose", body: "Each homeowner decides whether to activate their Home Profile." },
    ],
  },
  closing: { title: "Ready to give your past clients a clearer picture for 2027?", body: "We’ll walk through your list together and handle the setup for you." },
};
delete closingEn.included;

const closingEs: OfferContent = {
  ...lenderEs,
  eyebrow: "Planificación del hogar para 2027",
  headline: [["Deles a sus clientes anteriores una "], ["imagen más clara", true], [" de su casa en 2027."]],
  intro: "Deles a sus clientes anteriores un Perfil del Hogar de su firma para entender su casa, confirmar las actualizaciones de sus sistemas, definir prioridades y planificar lo que viene.",
  primaryCta: "Solicitar una demostración de la campaña",
  office: {
    title: "Para su oficina",
    points: [
      { title: "Deles a sus clientes anteriores un Perfil del Hogar útil todo el año.", body: "" },
      { title: "Invite a sus agentes aliados a compartirlo con sus clientes.", body: "" },
      { title: "Envíe a SuCasa una lista de propietarios.", body: "" },
    ],
  },
  receive: { ...lenderEs.receive, title: "Lo que reciben sus compradores" },
  agents: {
    title: [["Opcional: ", true], ["los agentes también pueden participar"]],
    points: [
      { title: "La participación de los agentes depende de usted", body: "la invitación al Perfil del Hogar funciona por sí sola, y también puede invitar a participar a los agentes de sus cierres." },
      { title: "Los agentes también pueden ofrecerlo", body: "un agente puede ofrecer el mismo Perfil del Hogar a sus propios clientes anteriores como agradecimiento." },
      { title: "Los agentes entran con la cuenta gratuita estándar de SuCasa", body: "cada agente se registra directamente con SuCasa, en las mismas condiciones que todos. Su firma no compra cuentas de agente." },
    ],
    imageAlt: lenderEs.agents.imageAlt,
  },
  setup: {
    ...lenderEs.setup,
    steps: [
      { title: "Comparta una hoja de cálculo", body: "Nombres, correos electrónicos y direcciones de las propiedades de los compradores anteriores que quiere invitar." },
      { title: "Revise y apruebe la invitación", body: "SuCasa prepara la invitación en inglés y español a nombre de su firma. Nada se envía hasta que usted la apruebe." },
      { title: "Los propietarios deciden", body: "Cada propietario decide si activa su Perfil del Hogar." },
    ],
  },
  closing: { title: "¿Listo para darles a sus clientes anteriores una imagen más clara para 2027?", body: "Revisaremos su lista juntos y nos encargaremos de la puesta en marcha." },
};
delete closingEs.included;

const CONTENT: Record<OfferAudience, Record<Language, OfferContent>> = {
  lender: { en: lenderEn, es: lenderEs },
  closing: { en: closingEn, es: closingEs },
};

export function offerContent(audience: OfferAudience, language: Language): OfferContent {
  return CONTENT[audience][language];
}

const FONT_HREF = "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&display=swap";

/** Shared head() for both offer pages. */
export function offerHead(opts: { path: string; title: string; description: string }) {
  const url = `https://sucasa.com${opts.path}`;
  return {
    meta: [
      { title: opts.title },
      { name: "description", content: opts.description },
      { property: "og:title", content: opts.title },
      { property: "og:description", content: opts.description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: url },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" as const },
      { rel: "stylesheet", href: FONT_HREF },
    ],
  };
}
