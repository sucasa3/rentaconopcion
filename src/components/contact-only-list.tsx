import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { ContactEditDialog, type EditableContact } from "@/components/contact-edit-dialog";
import { UploadReversePanel } from "@/components/upload-reverse-panel";

export type ContactOnlyRow = {
  id: string; batchId: string; name: string; phone: string | null; email: string | null;
  edited: boolean; canEdit: boolean; searchCount: number;
};

const VISIBLE = 10;
const digits = (v: string) => v.replace(/\D/g, "");

/** Search text only — segment chips, status filters and paging belong to homes, not to these contacts. */
export function matchContactOnly(rows: ContactOnlyRow[], query: string): ContactOnlyRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const qd = digits(q);
  return rows.filter((c) => c.name.toLowerCase().includes(q) || (c.email ?? "").toLowerCase().includes(q)
    || (qd.length >= 3 && digits(c.phone ?? "").includes(qd)));
}

/**
 * Contacts kept without a property. Shown under the client list on every page and under every
 * segment filter; never counted as clients or homes.
 */
export function ContactOnlyList({ portfolioId, contacts, query }: { portfolioId: string; contacts: ContactOnlyRow[]; query: string }) {
  const { language } = useLanguage();
  const L = (en: string, es: string) => (language === "es" ? es : en);
  const qc = useQueryClient();
  const [editing, setEditing] = useState<EditableContact | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [searchFor, setSearchFor] = useState<string | null>(null);
  const matched = useMemo(() => matchContactOnly(contacts, query), [contacts, query]);
  if (!contacts.length) return null;
  const shown = showAll || query.trim() ? matched : matched.slice(0, VISIBLE);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["lender-portfolio", portfolioId] });
    qc.invalidateQueries({ queryKey: ["upload-reverse"] });
  };
  return (
    <section className="mt-6 border-t border-border pt-5" aria-label={L("Contacts without a property", "Contactos sin propiedad")}>
      <h3 className="text-sm font-semibold text-foreground">
        {L(`Contacts without a property (${matched.length})`, `Contactos sin propiedad (${matched.length})`)}
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {L("Kept from your uploads. Not counted in clients, homes or the figures above.",
          "Guardados de tus cargas. No cuentan como clientes, casas ni en las cifras de arriba.")}
      </p>
      {matched.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{L("No contacts match this search.", "Ningún contacto coincide con esta búsqueda.")}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {shown.map((c) => (
            <li key={c.id} className="py-3" data-testid="contact-only-row">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium text-foreground">{c.name || "—"}</p>
                  <p className="mt-1 inline-flex rounded-full border border-border bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {L("Contact only — no property linked", "Solo contacto — sin propiedad vinculada")}
                  </p>
                  <p className="mt-1 break-words text-xs text-muted-foreground">
                    {[c.phone, c.email].filter(Boolean).join(" · ") || L("No phone or email", "Sin teléfono ni correo")}
                    {c.edited && <span className="ml-1">· {L("edited", "editado")}</span>}
                  </p>
                </div>
                {c.canEdit && (
                  <Button size="sm" variant="outline" className="shrink-0" aria-label={L(`Edit ${c.name}`, `Editar ${c.name}`)}
                    onClick={() => setEditing({ id: c.id, name: c.name, phone: c.phone, email: c.email })}>
                    <Pencil className="mr-1 size-3.5" />{L("Edit", "Editar")}
                  </Button>
                )}
              </div>
              {c.canEdit && (
                <button type="button" className="mt-2 text-xs font-medium text-primary underline-offset-2 hover:underline"
                  aria-expanded={searchFor === c.id} onClick={() => setSearchFor((v) => (v === c.id ? null : c.id))}>
                  {searchFor === c.id ? L("Hide owner search", "Ocultar búsqueda de propietario") : L("Owner search and history", "Búsqueda de propietario e historial")}
                </button>
              )}
              {searchFor === c.id && <UploadReversePanel batchId={c.batchId} onlyContactId={c.id} />}
            </li>
          ))}
        </ul>
      )}
      {!showAll && !query.trim() && matched.length > VISIBLE && (
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => setShowAll(true)}>
          {L(`Show all ${matched.length}`, `Ver los ${matched.length}`)}
        </Button>
      )}
      <ContactEditDialog contact={editing} onClose={() => setEditing(null)} onSaved={refresh} />
    </section>
  );
}
