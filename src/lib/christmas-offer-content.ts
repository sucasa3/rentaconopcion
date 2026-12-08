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
  included?: { title: string; items: Point[] };
  /** Benefits for the office. Shown right after the hero for lenders, after setup for closing firms. */
  office?: { title: string; points: Point[] };
  closing: { title: string; body: string };
  heroAlt: string;
};

export type OfferAudience = "lender" | "closing";

export const OFFER_CONTACT_EMAIL = "neil@sucasa.com";
export const OFFER_CONTACT_LINE = "Neil Terc — neil@sucasa.com · 678-485-3054";

export const OFFER_EMAIL_SUBJECT: Record<OfferAudience, string> = {
  lender: "Branch walkthrough request — SuCasa Christmas gift for past borrowers",
  closing: "Campaign walkthrough request — SuCasa Christmas gift for a closing firm",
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
  eyebrow: "For mortgage branches",
  headline: [["This "], ["Christmas", true], [", give your agent partners and past borrowers a gift they can "], ["use", true], ["."]],
  intro: "Give past borrowers a Home Profile in your branch’s name, and invite your agent partners to offer the same useful gift to their clients. Help families care for their homes while giving your team a reason to reconnect.",
  office: {
    title: "What this does for your branch",
    points: [
      { title: "Reconnect with past borrowers", body: "Give your team a useful reason to start a conversation and stay involved after closing." },
      { title: "Know whom to follow up with and why", body: "Selected packages include a one-time review of up to 100 existing borrower records with known property addresses. Your team receives a prioritized follow-up list with reasons drawn from available property and mortgage information." },
      { title: "Bring your agent partners into the experience", body: "Invite as many agent partners as you like through SuCasa’s standard signup. Each agent organization uses its existing free allowance of up to 100 Home Profiles." },
      { title: "Get help launching it", body: "Send your homeowner spreadsheet, review the bilingual invitation SuCasa prepares, and approve the campaign before launch." },
    ],
  },
  primaryCta: "Request a branch walkthrough",
  sampleCta: "View a sample home report",
  receive: { title: "What your homeowners receive", points: receiveEn, demoNote: "Fictional demo", phoneAlt: "SuCasa Home Profile on a phone, shown with fictional demo information" },
  agents: {
    title: [["Plus: ", true], ["a thank-you your agent partners can pass on"]],
    points: [
      { title: "Agents can give it to their clients too", body: "an agent partner can offer the same Home Profile to their own past clients as their thank-you." },
      { title: "Permission comes first", body: "collaboration happens only where the homeowner gives permission." },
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
  },
  closing: { title: "Ready to give this to your past borrowers this Christmas?", body: "We’ll walk through your list together and handle the setup for you." },
  heroAlt: "A family arriving at their front door at dusk, carrying a parcel",
};

const lenderEs: OfferContent = {
  eyebrow: "Para sucursales hipotecarias",
  headline: [["Esta "], ["Navidad", true], [", deles a sus agentes aliados y a sus clientes anteriores un regalo que sí van a "], ["usar", true], ["."]],
  intro: "Regale a sus clientes anteriores un Perfil del Hogar a nombre de su sucursal, e invite a sus agentes aliados a ofrecer el mismo regalo útil a sus propios clientes. Ayude a las familias a cuidar su casa y dele a su equipo un motivo para retomar el contacto.",
  office: {
    title: "Beneficios para su sucursal",
    points: [
      { title: "Retome el contacto con sus clientes anteriores", body: "Dele a su equipo un motivo útil para iniciar una conversación y seguir presente después del cierre." },
      { title: "Sepa a quién dar seguimiento y por qué", body: "Algunos paquetes incluyen una revisión única de hasta 100 expedientes de clientes actuales con dirección de propiedad conocida. Su equipo recibe una lista de seguimiento priorizada, con motivos basados en la información disponible sobre la propiedad y la hipoteca." },
      { title: "Sume a sus agentes aliados a la experiencia", body: "Invite a tantos agentes aliados como desee mediante el registro estándar de SuCasa. Cada organización de agentes usa su cupo gratuito existente de hasta 100 Perfiles del Hogar." },
      { title: "Reciba ayuda para lanzarlo", body: "Envíe su hoja de cálculo de propietarios, revise la invitación bilingüe que prepara SuCasa y apruebe la campaña antes del lanzamiento." },
    ],
  },
  primaryCta: "Solicitar una demostración para la sucursal",
  sampleCta: "Ver un informe de hogar de muestra",
  receive: { title: "Lo que reciben sus propietarios", points: receiveEs, demoNote: "Demostración ficticia", phoneAlt: "Perfil del Hogar de SuCasa en un teléfono, con información ficticia de demostración" },
  agents: {
    title: [["Además: ", true], ["un agradecimiento que sus agentes aliados pueden compartir"]],
    points: [
      { title: "Los agentes también pueden regalarlo", body: "un agente aliado puede ofrecer el mismo Perfil del Hogar a sus propios clientes anteriores como agradecimiento." },
      { title: "Primero, el permiso", body: "la colaboración ocurre solo cuando el propietario da su permiso." },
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
  },
  closing: { title: "¿Listo para regalar esto a sus clientes anteriores esta Navidad?", body: "Revisaremos su lista juntos y nos encargaremos de la puesta en marcha." },
  heroAlt: "Una familia llega a la puerta de su casa al atardecer con un paquete",
};

const closingEn: OfferContent = {
  ...lenderEn,
  eyebrow: "For title companies and closing attorneys",
  headline: [["This "], ["Christmas", true], [", give your agent partners and past buyers a gift they can "], ["use", true], ["."]],
  intro: "Offer past buyers a Home Profile in your firm’s name, and invite your agent partners to offer the same useful gift to their clients. SuCasa helps your office prepare the campaign.",
  primaryCta: "Request a campaign walkthrough",
  office: {
    title: "What your office gets",
    points: [
      { title: "A gift for your past buyers", body: "Offer a bilingual SuCasa Home Profile so families can organize home records and keep track of maintenance. Each homeowner chooses whether to activate." },
      { title: "Setup handled by SuCasa", body: "Share a spreadsheet with names, email addresses, and property addresses. SuCasa prepares the bilingual invitation in your office’s name for your approval." },
      { title: "Invite as many agent partners as you like", body: "Share the SuCasa signup link. Each agent organization joins directly under its standard free allowance of up to 100 Home Profiles." },
      { title: "Campaign totals for your office", body: "See how many households were invited and how many activated. Individual homeowner information stays private." },
    ],
  },
  receive: { ...lenderEn.receive, title: "What your buyers receive" },
  agents: {
    title: [["Optional: ", true], ["agents can take part too"]],
    points: [
      { title: "Agent participation is up to you", body: "the gift works on its own, and you can also invite the agents from your closings to take part." },
      { title: "Agents can give it to their clients too", body: "an agent can offer the same Home Profile to their own past clients as their thank-you." },
      { title: "Agents join through SuCasa’s standard free account", body: "each agent signs up directly with SuCasa, on the same terms as everyone else. Your firm buys no agent seats." },
      { title: "Permission comes first", body: "collaboration happens only where the homeowner gives permission." },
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
  closing: { title: "Ready to give this to your past buyers this Christmas?", body: "We’ll walk through your list together and handle the setup for you." },
};
delete closingEn.included;

const closingEs: OfferContent = {
  ...lenderEs,
  eyebrow: "Para compañías de títulos y abogados de cierre",
  headline: [["Esta "], ["Navidad", true], [", deles a sus agentes aliados y a sus compradores anteriores un regalo que sí van a "], ["usar", true], ["."]],
  intro: "Ofrezca a sus compradores anteriores un Perfil del Hogar a nombre de su firma, e invite a sus agentes aliados a ofrecer el mismo regalo útil a sus propios clientes. SuCasa ayuda a su oficina a preparar la campaña.",
  primaryCta: "Solicitar una demostración de la campaña",
  office: {
    title: "Qué recibe su oficina",
    points: [
      { title: "Un regalo para sus compradores anteriores", body: "Ofrezca un Perfil del Hogar de SuCasa bilingüe para que las familias organicen los documentos de su casa y lleven el control del mantenimiento. Cada propietario decide si lo activa." },
      { title: "SuCasa se encarga de la puesta en marcha", body: "Comparta una hoja de cálculo con nombres, correos electrónicos y direcciones de las propiedades. SuCasa prepara la invitación bilingüe a nombre de su oficina para que usted la apruebe." },
      { title: "Invite a tantos agentes aliados como desee", body: "Comparta el enlace de registro de SuCasa. Cada organización de agentes se registra directamente con su cupo gratuito estándar de hasta 100 Perfiles del Hogar." },
      { title: "Totales de la campaña para su oficina", body: "Vea cuántos hogares fueron invitados y cuántos activaron su Perfil del Hogar. La información individual de los propietarios se mantiene privada." },
    ],
  },
  receive: { ...lenderEs.receive, title: "Lo que reciben sus compradores" },
  agents: {
    title: [["Opcional: ", true], ["los agentes también pueden participar"]],
    points: [
      { title: "La participación de los agentes depende de usted", body: "el regalo funciona por sí solo, y también puede invitar a participar a los agentes de sus cierres." },
      { title: "Los agentes también pueden regalarlo", body: "un agente puede ofrecer el mismo Perfil del Hogar a sus propios clientes anteriores como agradecimiento." },
      { title: "Los agentes entran con la cuenta gratuita estándar de SuCasa", body: "cada agente se registra directamente con SuCasa, en las mismas condiciones que todos. Su firma no compra cuentas de agente." },
      { title: "Primero, el permiso", body: "la colaboración ocurre solo cuando el propietario da su permiso." },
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
  closing: { title: "¿Listo para regalar esto a sus compradores anteriores esta Navidad?", body: "Revisaremos su lista juntos y nos encargaremos de la puesta en marcha." },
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
