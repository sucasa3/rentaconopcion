import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/lib/i18n";
import { createGiftInvite, listGiftInvites } from "@/lib/homeowner-claim.functions";

/**
 * Gift a Home Record with only a name plus an email or mobile number. The
 * recipient enters their own address. Nothing is sent from here.
 */
export function GiftInviteCard({ portfolioId }: { portfolioId: string }) {
  const { language } = useLanguage();
  const L = (en: string, es: string) => (language === "es" ? es : en);
  const qc = useQueryClient();
  const createFn = useServerFn(createGiftInvite);
  const listFn = useServerFn(listGiftInvites);
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [copied, setCopied] = useState(false);
  const { data: gifts } = useQuery({ queryKey: ["gift-invites", portfolioId], queryFn: () => listFn({ data: { portfolioId } }) });
  const create = useMutation({
    mutationFn: () => createFn({ data: { portfolioId, name: form.name, email: form.email.trim(), phone: form.phone.trim(), origin: window.location.origin } }),
    onSuccess: () => { setCopied(false); setForm({ name: "", email: "", phone: "" }); void qc.invalidateQueries({ queryKey: ["gift-invites", portfolioId] }); },
  });
  const copy = async (text: string) => { await navigator.clipboard.writeText(text); setCopied(true); };
  const ready = form.name.trim().length > 0 && (form.email.trim().length > 3 || form.phone.trim().length > 6);
  const status = (g: NonNullable<typeof gifts>[number]) =>
    g.state === "claimed"
      ? g.connection === "accepted"
        ? g.inBook ? L("Claimed — connected and added to your book", "Reclamado — conectado y agregado a tu cartera") : L("Claimed — connected (not added: your book is full)", "Reclamado — conectado (no agregado: tu cartera está llena)")
        : g.connection === "conflict" ? L("Claimed — already linked to another account", "Reclamado — ya vinculado a otra cuenta") : L("Claimed — chose not to connect", "Reclamado — decidió no conectarse")
      : g.state === "expired" ? L("Link expired", "Enlace vencido")
      : g.state === "replaced" ? L("Replaced by a newer link", "Reemplazado por un enlace más reciente")
      : L("Link created — not claimed yet", "Enlace creado — aún no reclamado");

  return (
    <div className="rounded-3xl border border-border bg-card p-4 shadow-soft sm:p-6" data-testid="gift-invite-card">
      <div className="flex items-center gap-2">
        <Gift className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <h2 className="text-base font-semibold">{L("Gift a Home Record", "Regala un Registro de Hogar")}</h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {L("Just a name plus an email or mobile number. They enter their own address when they open the link.", "Solo un nombre más un correo o un celular. La persona ingresa su propia dirección al abrir el enlace.")}
      </p>
      <form className="mt-4 grid gap-2 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); if (ready && !create.isPending) create.mutate(); }}>
        <Input aria-label={L("Full name", "Nombre completo")} placeholder={L("Full name", "Nombre completo")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input type="email" aria-label={L("Email", "Correo")} placeholder={L("Email", "Correo")} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Input type="tel" aria-label={L("Mobile number", "Celular")} placeholder={L("Mobile number", "Celular")} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Button type="submit" disabled={!ready || create.isPending} className="sm:col-span-3 sm:w-fit">
          {create.isPending ? L("Creating…", "Creando…") : L("Create gift link", "Crear enlace de regalo")}
        </Button>
      </form>
      {create.error && <p role="alert" className="mt-2 text-sm text-destructive">{(create.error as Error).message}</p>}
      {create.data && (
        <div className="mt-4 space-y-2 rounded-2xl border border-border bg-secondary/50 p-3">
          <p className="break-all text-xs text-muted-foreground" data-testid="gift-link">{create.data.url}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => copy(create.data.url)}><Copy aria-hidden="true" />{L("Copy link", "Copiar enlace")}</Button>
            <Button size="sm" variant="outline" onClick={() => copy(create.data.messages.en)}>{L("Copy English text", "Copiar texto en inglés")}</Button>
            <Button size="sm" variant="outline" onClick={() => copy(create.data.messages.es)}>Copiar texto en español</Button>
          </div>
          <p className="text-xs text-muted-foreground">
            {copied ? L("Copied. ", "Copiado. ") : ""}{L("Nothing is sent automatically — paste it into your own email or text. The link works for 14 days.", "No se envía nada automáticamente — pégalo en tu propio correo o mensaje. El enlace funciona por 14 días.")}
          </p>
        </div>
      )}
      {gifts && gifts.length > 0 && (
        <ul className="mt-4 divide-y divide-border text-sm">
          {gifts.map((g) => (
            <li key={g.id} className="grid grid-cols-[minmax(0,1fr)] gap-0.5 py-2">
              <span className="min-w-0 truncate font-medium">{g.name} <span className="font-normal text-muted-foreground">· {g.email ?? g.phone}</span></span>
              <span className="text-xs text-muted-foreground">{status(g)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
