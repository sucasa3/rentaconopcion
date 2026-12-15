// Pure wording and formatting for homeowner-planning package purchases (formerly the Christmas offer), shared by the
// offer pages, the confirmation page, the onboarding email and tests.
// Prices, allowances, waves and entitlements always come from the package
// definition (the invitation_packages rows) — never from numbers in this file.

export type PackageLanguage = "en" | "es";
export type PackageOfficeType = "lender" | "title" | "attorney";
export type PackageAudience = "lender" | "closing";

export type PublicPackage = {
  key: string; name: string; priceCents: number; activations: number; waves: number;
  termMonths: number; lenderStaffUsers: number; lenderReviewRecords: number;
};

export const PACKAGE_CONTACT_EMAIL = "Neil@SuCasa.com";
export const PACKAGE_CONTACT_PHONE = "678-485-3054";

/** Office types a page may sell to. The lender page is always a lender branch. */
export function officeTypesFor(audience: PackageAudience): PackageOfficeType[] {
  return audience === "lender" ? ["lender"] : ["title", "attorney"];
}

export function audiencePath(officeType: PackageOfficeType): "/lenders/offer" | "/christmas-gift" {
  return officeType === "lender" ? "/lenders/offer" : "/christmas-gift";
}

/** US dollars; cents shown only when the amount has them. */
export function formatMoney(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100);
}

export const formatCount = (n: number): string => new Intl.NumberFormat("en-US").format(n);

/** A calendar date (YYYY-MM-DD) written out, never shifted by a time zone. */
export function formatDay(iso: string, language: PackageLanguage): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString(language === "es" ? "es-US" : "en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });
}

/**
 * The term's stored end is the first day outside it (activations count while
 * today is before it), so the last day of service is the day before.
 */
export function lastServiceDay(termEndsOn: string): string {
  const d = new Date(`${termEndsOn}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const NUMBER_WORD: Record<PackageLanguage, Record<number, string>> = {
  en: { 1: "One", 2: "Two", 3: "Three" },
  es: { 1: "Una", 2: "Dos", 3: "Tres" },
};

/** "One invitation wave" / "Two invitation waves sharing the same activation allowance". */
export function waveLine(waves: number, language: PackageLanguage): string {
  const word = NUMBER_WORD[language][waves] ?? String(waves);
  if (language === "es") return waves === 1 ? `${word} ronda de invitaciones` : `${word} rondas de invitaciones que comparten el mismo cupo de activaciones`;
  return waves === 1 ? `${word} invitation wave` : `${word} invitation waves sharing the same activation allowance`;
}

/** "1 invitation wave" / "2 invitation waves" (email and confirmation summary). */
export function waveCount(waves: number, language: PackageLanguage): string {
  if (language === "es") return `${waves} ${waves === 1 ? "ronda de invitaciones" : "rondas de invitaciones"}`;
  return `${waves} invitation ${waves === 1 ? "wave" : "waves"}`;
}

export function activationLine(activations: number, language: PackageLanguage): string {
  return language === "es"
    ? `Hasta ${formatCount(activations)} activaciones de Perfiles del Hogar`
    : `Up to ${formatCount(activations)} homeowner activations`;
}

/** What a card lists: only what the package definition supports for this audience. */
export function packageFeatures(p: PublicPackage, audience: PackageAudience, language: PackageLanguage): string[] {
  const es = language === "es";
  const out = [activationLine(p.activations, language), waveLine(p.waves, language)];
  if (audience === "lender") {
    out.push(es ? `Hasta ${p.lenderStaffUsers} usuarios del personal de la sucursal` : `Up to ${p.lenderStaffUsers} branch staff users`);
    if (p.lenderReviewRecords > 0) {
      out.push(es
        ? `Revisión única de hasta ${formatCount(p.lenderReviewRecords)} expedientes de prestatarios con dirección conocida`
        : `One-time review of up to ${formatCount(p.lenderReviewRecords)} borrower records with known addresses`);
    }
  } else {
    out.push(es ? "Totales de la campaña para su oficina" : "Campaign totals for your office");
  }
  out.push(es ? "Invitaciones ilimitadas para agentes aliados" : "Unlimited agent-partner invitations");
  return out;
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? "";
}

export type PackageCopy = {
  title: string; paidOnce: string; term: string; choose: string; explain: string; question: string; emailNeil: string;
  cancelled: string; unavailable: string;
  form: {
    title: (pkg: string, price: string) => string; name: string; email: string; office: Record<PackageAudience, string>;
    officeType: string; types: Record<PackageOfficeType, string>; submit: string; working: string; secure: string;
    invalid: string; failed: string;
  };
  thanks: {
    processingTitle: string; processingBody: string; slow: string; title: string; summary: string;
    labels: { pkg: string; paid: string; activations: string; waves: string; dates: string; office: string };
    through: (start: string, end: string) => string; nextTitle: string;
    steps: { title: string; body: string }[]; secure: string; upload: string;
    failedTitle: string; failedBody: string; expiredBody: string; retry: string; notFoundTitle: string; notFoundBody: string;
    testNote: string;
  };
};

const en: PackageCopy = {
  title: "Choose your 2027 homeowner-planning package",
  paidOnce: "paid once",
  term: "One payment. 12 months from purchase.",
  choose: "Choose this package",
  explain: "An activation counts when a household completes the Home Profile activation process. Imported contacts are not activations: uploading your list does not use your activation allowance.",
  question: "Have a question?",
  emailNeil: "Email Neil",
  cancelled: "Your payment wasn’t completed and you haven’t been charged. Choose a package whenever you’re ready to try again.",
  unavailable: "Packages can’t be shown right now. Please email Neil and he’ll help you directly.",
  form: {
    title: (pkg, price) => `${pkg} — ${price} paid once`,
    name: "Your full name",
    email: "Email address",
    office: { lender: "Branch or company name", closing: "Office or company name" },
    officeType: "Type of office",
    types: { lender: "Lender branch", title: "Title company", attorney: "Closing attorney" },
    submit: "Continue to secure payment",
    working: "Opening secure payment…",
    secure: "You’ll pay on a secure Stripe page. Nothing is charged until you confirm there.",
    invalid: "Please fill in your name, a valid email address and your office name.",
    failed: "We couldn’t open the payment page. Please try again, or email Neil.",
  },
  thanks: {
    processingTitle: "Confirming your payment…",
    processingBody: "This usually takes a few seconds. Please keep this page open.",
    slow: "This is taking longer than usual. Your onboarding email will arrive as soon as the payment is confirmed — you can also email Neil.",
    title: "Thank you — let’s get your homeowner invitations ready.",
    summary: "Your purchase",
    labels: { pkg: "Package", paid: "Total paid", activations: "Activation allowance", waves: "Invitation waves", dates: "Service dates", office: "Office" },
    through: (start, end) => `${start} through ${end}`,
    nextTitle: "Next steps",
    steps: [
      { title: "Prepare your homeowner list", body: "Use a CSV or Excel spreadsheet with the homeowner’s name, email, property address, city, state, and ZIP code. A language column is optional." },
      { title: "Confirm your branding", body: "Reply to the onboarding email with the office name you want homeowners to see and your logo, if available." },
      { title: "Review your invitation", body: "SuCasa will prepare your invitation for approval and coordinate the send date with you." },
      { title: "Launch your invitations", body: "After you approve the invitation, SuCasa will send it and track homeowner activations." },
    ],
    secure: "Please use the secure upload process for your homeowner list. Neil will help coordinate access.",
    upload: "Neil will send you upload instructions — please don’t email the list itself.",
    failedTitle: "Your payment didn’t go through.",
    failedBody: "You haven’t been charged. You can choose your package again and retry.",
    expiredBody: "The payment page expired before it was completed, so nothing was charged. You can choose your package again.",
    retry: "Back to the packages",
    notFoundTitle: "We couldn’t find that purchase.",
    notFoundBody: "If you completed a payment, your onboarding email will still arrive. For help, email Neil.",
    testNote: "Test purchase — no real payment was taken.",
  },
};

const es: PackageCopy = {
  title: "Elija su paquete de planificación del hogar 2027",
  paidOnce: "pago único",
  term: "Un solo pago. 12 meses a partir de la compra.",
  choose: "Elegir este paquete",
  explain: "Una activación cuenta cuando un hogar completa el proceso de activación de su Perfil del Hogar. Los contactos importados no son activaciones: subir su lista no consume su cupo de activaciones.",
  question: "¿Tiene alguna pregunta?",
  emailNeil: "Escríbale a Neil",
  cancelled: "Su pago no se completó y no se le ha cobrado nada. Elija un paquete cuando quiera intentarlo de nuevo.",
  unavailable: "En este momento no podemos mostrar los paquetes. Escríbale a Neil y él le ayudará directamente.",
  form: {
    title: (pkg, price) => `${pkg} — ${price}, pago único`,
    name: "Su nombre completo",
    email: "Correo electrónico",
    office: { lender: "Nombre de la sucursal o empresa", closing: "Nombre de la oficina o empresa" },
    officeType: "Tipo de oficina",
    types: { lender: "Sucursal de préstamos", title: "Compañía de títulos", attorney: "Abogado de cierres" },
    submit: "Continuar al pago seguro",
    working: "Abriendo el pago seguro…",
    secure: "Pagará en una página segura de Stripe. No se cobra nada hasta que usted lo confirme allí.",
    invalid: "Por favor indique su nombre, un correo electrónico válido y el nombre de su oficina.",
    failed: "No pudimos abrir la página de pago. Inténtelo de nuevo o escríbale a Neil.",
  },
  thanks: {
    processingTitle: "Confirmando su pago…",
    processingBody: "Normalmente toma unos segundos. Por favor mantenga esta página abierta.",
    slow: "Está tardando más de lo normal. Recibirá el correo de bienvenida en cuanto se confirme el pago; también puede escribirle a Neil.",
    title: "Gracias: preparemos sus invitaciones.",
    summary: "Su compra",
    labels: { pkg: "Paquete", paid: "Total pagado", activations: "Cupo de activaciones", waves: "Rondas de invitaciones", dates: "Fechas de servicio", office: "Oficina" },
    through: (start, end) => `Del ${start} al ${end}`,
    nextTitle: "Próximos pasos",
    steps: [
      { title: "Prepare su lista de propietarios", body: "Use una hoja de cálculo CSV o Excel con el nombre, correo electrónico, dirección de la propiedad, ciudad, estado y código postal de cada propietario. La columna de idioma es opcional." },
      { title: "Confirme su marca", body: "Responda al correo de bienvenida con el nombre de la oficina que quiere que vean los propietarios y su logotipo, si lo tiene." },
      { title: "Revise su invitación", body: "SuCasa preparará su invitación para que la apruebe y coordinará con usted la fecha de envío." },
      { title: "Lance sus invitaciones", body: "Después de que apruebe la invitación, SuCasa la enviará y dará seguimiento a las activaciones." },
    ],
    secure: "Por favor use el proceso de carga segura para su lista de propietarios. Neil le ayudará a coordinar el acceso.",
    upload: "Neil le enviará las instrucciones de carga; por favor no envíe la lista por correo electrónico.",
    failedTitle: "Su pago no se procesó.",
    failedBody: "No se le ha cobrado nada. Puede elegir su paquete de nuevo e intentarlo otra vez.",
    expiredBody: "La página de pago venció antes de completarse, así que no se cobró nada. Puede elegir su paquete de nuevo.",
    retry: "Volver a los paquetes",
    notFoundTitle: "No encontramos esa compra.",
    notFoundBody: "Si completó un pago, igual recibirá el correo de bienvenida. Si necesita ayuda, escríbale a Neil.",
    testNote: "Compra de prueba: no se realizó ningún cobro real.",
  },
};

export function packageCopy(language: PackageLanguage): PackageCopy {
  return language === "es" ? es : en;
}
