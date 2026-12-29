import { RequestInbox } from "./seller-intent-card";
import { useUserId } from "@/hooks/use-user-id";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Gift, Link2, Mail, MessageSquare, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/lib/i18n";
import {
  createGiftInvite,
  manageGiftInvite,
  listGiftInvites,
} from "@/lib/homeowner-claim.functions";

/**
 * Gift a Home Profile with only a name plus an email or mobile number. The
 * sender's own book is resolved on the server; the recipient enters their own
 * address privately. Claiming a gift never adds a contact.
 */
export function GiftInviteCard({
  workspace,
  orgId,
}: {
  workspace: "agent" | "lender";
  orgId?: string | null;
}) {
  const { language } = useLanguage();
  const L = (en: string, es: string) => (language === "es" ? es : en);
  const qc = useQueryClient();
  const createFn = useServerFn(createGiftInvite);
  const manageFn = useServerFn(manageGiftInvite);
  const listFn = useServerFn(listGiftInvites);
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [lang, setLang] = useState<"en" | "es">(language === "es" ? "es" : "en");
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
  }, []);
  const user = useUserId();
  const {
    data: gifts,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["gift-invites", user, workspace, orgId],
    enabled: !!user,
    gcTime: 0,
    queryFn: () => listFn({ data: { workspace, orgId: orgId ?? undefined } }),
  });
  type GiftRow = NonNullable<typeof gifts>[number];
  const manage = useMutation({
    mutationFn: ({ gift, action }: { gift: GiftRow; action: "reuse" | "resend" | "replace" }) =>
      manageFn({
        data: {
          id: gift.id,
          expiresAt: gift.expiresAt,
          action,
          workspace,
          orgId: orgId ?? undefined,
          lang,
          origin: window.location.origin,
        },
      }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["gift-invites"] }),
  });
  const create = useMutation({
    onMutate: () => manage.reset(),
    mutationFn: (sendEmail: boolean) =>
      createFn({
        data: {
          name: form.name,
          email: form.email.trim(),
          phone: form.phone.trim(),
          workspace,
          orgId: orgId ?? undefined,
          lang,
          sendEmail,
          origin: window.location.origin,
        },
      }),
    onSuccess: () => {
      setCopied(false);
      setForm({ name: "", email: "", phone: "" });
      return qc.invalidateQueries({ queryKey: ["gift-invites"] });
    },
  });
  const busy = create.isPending || manage.isPending;
  function act(gift: GiftRow, action: "reuse" | "resend" | "replace") {
    if (busy) return;
    if (
      action === "replace" &&
      !window.confirm(
        L(
          `Create a new 14-day link for ${gift.name}? The previous link will stop working. No email will be sent.`,
          `¿Crear un enlace nuevo de 14 días para ${gift.name}? El enlace anterior dejará de funcionar. No se enviará ningún correo.`,
        ),
      )
    )
      return;
    if (
      action === "resend" &&
      !window.confirm(
        L(
          `Send this invitation to ${gift.email} in ${lang === "es" ? "Spanish" : "English"}?`,
          `¿Enviar esta invitación a ${gift.email} en ${lang === "es" ? "español" : "inglés"}?`,
        ),
      )
    )
      return;
    create.reset();
    setCopied(false);
    manage.mutate({ gift, action });
  }
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      window.prompt(L("Copy this text", "Copia este texto"), text);
    }
  };
  const hasName = form.name.trim().length > 0;
  const hasEmail = form.email.trim().length > 3;
  const ready = hasName && (hasEmail || form.phone.trim().length > 6);

  const status = (g: NonNullable<typeof gifts>[number]) =>
    g.state === "claimed"
      ? g.connection === "accepted"
        ? g.inBook
          ? L(
              "Claimed — connected and added to your book",
              "Reclamado — conectado y agregado a tu cartera",
            )
          : L(
              "Claimed — connected (not added: your book is full)",
              "Reclamado — conectado (no agregado: tu cartera está llena)",
            )
        : g.connection === "conflict"
          ? L(
              "Claimed — already linked to another account",
              "Reclamado — ya vinculado a otra cuenta",
            )
          : L("Claimed", "Reclamado")
      : g.state === "expired"
        ? L("Link expired", "Enlace vencido")
        : g.state === "replaced"
          ? L("Replaced by a newer link", "Reemplazado por un enlace más reciente")
          : g.emailed
            ? L("Email sent — not claimed yet", "Correo enviado — aún no reclamado")
            : L("Link created — not claimed yet", "Enlace creado — aún no reclamado");

  function sharePanel(result: NonNullable<typeof create.data>) {
    const message = result.messages[lang];
    return (
      <div className="mt-4 space-y-2 min-w-0 rounded-2xl border border-border bg-secondary/50 p-3">
        {result.emailed && (
          <p
            role="status"
            className={`text-sm font-medium ${result.emailed === "sent" ? "text-status-positive" : "text-destructive"}`}
          >
            {result.emailed === "sent"
              ? L("Email sent.", "Correo enviado.")
              : result.emailed === "blocked"
                ? L(
                    "Email not sent: this person's contact preference prevents it.",
                    "Correo no enviado: la preferencia de contacto de esta persona lo impide.",
                  )
                : L(
                    "Email could not be sent. You can still share the link below.",
                    "No se pudo enviar el correo. Aún puedes compartir el enlace.",
                  )}
          </p>
        )}
        <p className="break-all text-xs text-muted-foreground" data-testid="gift-link">
          {result.url}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => copy(result.url)}>
            <Copy aria-hidden="true" />
            {L("Copy link", "Copiar enlace")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => copy(message)}>
            {L("Copy message", "Copiar mensaje")}
          </Button>
          <Button size="sm" className="min-h-11 h-auto whitespace-normal" variant="outline" asChild>
            <a
              href={`sms:${result.phone ?? ""}?&body=${encodeURIComponent(message)}`}
              data-testid="gift-sms"
            >
              <MessageSquare aria-hidden="true" />
              {L("Text from my phone", "Enviar texto desde mi teléfono")}
            </a>
          </Button>
          {canShare && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.share({ text: message }).catch(() => undefined);
              }}
            >
              <Share2 aria-hidden="true" />
              {L("Share", "Compartir")}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {copied ? L("Copied. ", "Copiado. ") : ""}
          {L("Texts go from your own phone.", "Los textos salen de tu propio teléfono.")}{" "}
          {L("Expires", "Vence")} {new Date(result.expiresAt).toLocaleDateString(language)}
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-3xl border border-primary/30 bg-card p-4 shadow-soft sm:p-6"
      data-testid="gift-invite-card"
    >
      <RequestInbox workspace={workspace} orgId={orgId ?? undefined} />
      <div className="flex items-center gap-2">
        <Gift className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <h2 className="text-base font-semibold">
          {L("Gift a Home Profile", "Regala un Perfil de Hogar")}
        </h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {L(
          "Enter a name and an email or mobile number. You can see when the gift is claimed. Their home address and Home Profile stay private.",
          "Ingresa un nombre y un correo o celular. Puedes ver cuándo se reclama el regalo. La dirección y el Perfil del Hogar se mantienen privados.",
        )}
      </p>
      <form
        className="mt-4 grid gap-2 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) create.mutate(false);
        }}
      >
        <Input
          aria-label={L("Full name", "Nombre completo")}
          placeholder={L("Full name", "Nombre completo")}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <Input
          type="email"
          aria-label={L("Email", "Correo")}
          placeholder={L("Email", "Correo")}
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <Input
          type="tel"
          aria-label={L("Mobile number", "Celular")}
          placeholder={L("Mobile number", "Celular")}
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
        />
        <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
          <div
            role="group"
            aria-label={L("Invitation language", "Idioma de la invitación")}
            className="inline-flex rounded-full border border-border p-0.5 text-xs"
          >
            {(["en", "es"] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
                className={`min-h-9 rounded-full px-3 font-medium ${lang === l ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                {l === "en" ? "English" : "Español"}
              </button>
            ))}
          </div>
          <Button
            type="button"
            disabled={!hasName || !hasEmail || busy}
            onClick={() => create.mutate(true)}
          >
            <Mail aria-hidden="true" />
            {L("Send email", "Enviar correo")}
          </Button>
          <Button type="submit" variant="outline" disabled={!ready || busy}>
            <Link2 aria-hidden="true" />
            {create.isPending ? L("Creating…", "Creando…") : L("Create link", "Crear enlace")}
          </Button>
        </div>
      </form>
      {create.error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {(create.error as Error).message}
        </p>
      )}
      {create.data &&
        (!gifts ||
          gifts.some(
            (g) =>
              g.id === create.data.id &&
              g.state === "link_copied" &&
              Date.parse(g.expiresAt) === Date.parse(create.data.expiresAt),
          ) ||
          create.isPending) &&
        sharePanel(create.data)}
      {isError && (
        <Button variant="outline" onClick={() => void refetch()}>
          {L("Reload gifts", "Volver a cargar regalos")}
        </Button>
      )}
      {gifts && gifts.length > 0 && (
        <section className="mt-5">
          <h3 className="font-semibold">{L("Recent gifts", "Regalos recientes")}</h3>
          <ul className="mt-1 divide-y divide-border text-sm">
            {gifts.map((g) => (
              <li key={g.id} className="grid grid-cols-[minmax(0,1fr)] gap-0.5 py-2">
                <span className="min-w-0 break-words font-medium">
                  {g.name}{" "}
                  <span className="font-normal text-muted-foreground">· {g.email ?? g.phone}</span>
                </span>
                <span className="text-xs text-muted-foreground">{status(g)}</span>
                {(g.state === "link_copied" || g.state === "expired") && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {g.state === "link_copied" && g.hasCode && (
                      <>
                        <Button
                          className="min-h-11"
                          size="sm"
                          disabled={busy}
                          onClick={() => act(g, "reuse")}
                        >
                          <Link2 aria-hidden />
                          {L("Reuse link", "Usar enlace")}
                        </Button>
                        {g.email && (
                          <Button
                            className="min-h-11"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => act(g, "resend")}
                          >
                            <Mail aria-hidden />
                            {g.emailed
                              ? L("Resend email", "Reenviar correo")
                              : L("Send email", "Enviar correo")}
                          </Button>
                        )}
                      </>
                    )}
                    <Button
                      className="min-h-11"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => act(g, "replace")}
                    >
                      {L("New link", "Nuevo enlace")}
                    </Button>
                  </div>
                )}
                {manage.variables?.gift.id === g.id && (
                  <>
                    {manage.isPending && (
                      <span role="status">{L("Updating…", "Actualizando…")}</span>
                    )}
                    {manage.error && (
                      <p role="alert">
                        {L(
                          "Could not use this invitation. Check its status and contact preferences.",
                          "No se pudo usar la invitación. Revisa el estado y las preferencias de contacto.",
                        )}
                      </p>
                    )}
                    {manage.data &&
                      g.state === "link_copied" &&
                      Date.parse(g.expiresAt) === Date.parse(manage.data.expiresAt) &&
                      sharePanel(manage.data)}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
