import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { ContactEditDialog, type EditableContact } from "@/components/contact-edit-dialog";
import { UploadReversePanel } from "@/components/upload-reverse-panel";
import { matchContactOnly, type ContactOnlyRow } from "@/lib/staged-contacts";

export { matchContactOnly, type ContactOnlyRow };

const VISIBLE = 10;

/** Says how many homes and how many retained contacts a search found. Contacts are never added to the home count. */
export function RosterResultCount({ homes, contacts, homesLabel }: { homes: number; contacts: number; homesLabel: { en: [string, string]; es: [string, string] } }) {
  const { language } = useLanguage();
  const es = language === "es";
  const [one, many] = es ? homesLabel.es : homesLabel.en;
  const contactWord = es ? (contacts === 1 ? "contacto sin propiedad" : "contactos sin propiedad") : (contacts === 1 ? "contact without a property" : "contacts without a property");
  return (
    <p className="mt-3 text-xs text-muted-foreground" role="status" data-testid="roster-result-count">
      {homes.toLocaleString()} {homes === 1 ? one : many} · {contacts.toLocaleString()} {contactWord}
    </p>
  );
}

/**
 * Contacts kept without a property. Shown under the client list on every page and under every
 * segment filter; never counted as clients or homes.
 */
export function ContactOnlyList({ portfolioId, contacts, query, figures, ownerSearch, first = false }: {
  portfolioId: string; contacts: ContactOnlyRow[]; query: string;
  /** Property figure names for this roster; a contact has none, so each shows "—". */
  figures: string[];
  /** Whether owner search is switched on for the signed-in person. Editing rights still come per contact. */
  ownerSearch: boolean;
  /** True when shown directly under the search box, above the homes. */
  first?: boolean;
}) {
  const { language } = useLanguage();
  const L = (en: string, es: string) => (language === "es" ? es : en);
  const qc = useQueryClient();
  const [editing, setEditing] = useState<EditableContact | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [searchFor, setSearchFor] = useState<string | null>(null);
  const matched = useMemo(() => matchContactOnly(contacts, query), [contacts, query]);
  if (!contacts.length) return null;
  // While searching, an empty contact list says nothing useful: the roster reports "no match" once.
  if (query.trim() && matched.length === 0) return null;
  const shown = showAll || query.trim() ? matched : matched.slice(0, VISIBLE);
  const refresh = (saved?: EditableContact) => {
    // Show the correction at once; a large roster can take a while to reload behind it.
    if (saved) {
      for (const key of [["lender-portfolio", portfolioId], ["agent-portfolio", portfolioId]]) {
        qc.setQueriesData<{ contacts?: ContactOnlyRow[] }>({ queryKey: key }, (prev) => prev?.contacts
          ? { ...prev, contacts: prev.contacts.map((c) => (c.id === saved.id ? { ...c, name: saved.name, phone: saved.phone, email: saved.email, edited: true } : c)) }
          : prev);
      }
    }
    qc.invalidateQueries({ queryKey: ["lender-portfolio", portfolioId] });
    qc.invalidateQueries({ queryKey: ["agent-portfolio", portfolioId] });
    qc.invalidateQueries({ queryKey: ["upload-reverse"] });
  };
  return (
    <section className={first ? "mt-4 border-b border-border pb-4" : "mt-6 border-t border-border pt-5"} data-testid="contact-only-section" aria-label={L("Contacts without a property", "Contactos sin propiedad")}>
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
                  {figures.length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground" data-testid="contact-only-figures">
                      {figures.map((f) => `${f} —`).join(" · ")}
                    </p>
                  )}
                </div>
                {c.canEdit && (
                  <Button size="sm" variant="outline" className="shrink-0" aria-label={L(`Edit ${c.name}`, `Editar ${c.name}`)}
                    onClick={() => setEditing({ id: c.id, name: c.name, phone: c.phone, email: c.email })}>
                    <Pencil className="mr-1 size-3.5" />{L("Edit", "Editar")}
                  </Button>
                )}
              </div>
              {c.canEdit && ownerSearch && (
                <button type="button" className="mt-2 text-xs font-medium text-primary underline-offset-2 hover:underline"
                  aria-expanded={searchFor === c.id} onClick={() => setSearchFor((v) => (v === c.id ? null : c.id))}>
                  {searchFor === c.id ? L("Hide owner search", "Ocultar búsqueda de propietario") : L("Owner search and history", "Búsqueda de propietario e historial")}
                </button>
              )}
              {c.canEdit && ownerSearch && searchFor === c.id && <UploadReversePanel batchId={c.batchId} onlyContactId={c.id} />}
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
