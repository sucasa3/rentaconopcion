import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Search, Pencil } from "lucide-react";
import { ContactEditDialog, type EditableContact } from "@/components/contact-edit-dialog";
import { getUploadReverseResults, approveUploadReverseSearch, confirmUploadReverseMatch, dismissUploadReverseMatch, approveUploadReverseRerun } from "@/lib/upload-reverse.functions";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription,
  AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";

type Candidate = { id: string; address: string; status: string; contactName: string | null; personName: string | null; ownerFlag: boolean | null; identity: string };

export function UploadReversePanel({ batchId, onlyContactId }: { batchId: string; onlyContactId?: string }) {
  const { language } = useLanguage();
  const L = (en: string, es: string) => language === "es" ? es : en;
  const [selected, setSelected] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [property, setProperty] = useState<Candidate | null>(null);
  const [editing, setEditing] = useState<EditableContact | null>(null);
  const qc = useQueryClient();
  const read = useServerFn(getUploadReverseResults);
  const approve = useServerFn(approveUploadReverseSearch);
  const confirm = useServerFn(confirmUploadReverseMatch);
  const again = useServerFn(approveUploadReverseRerun);
  const dismiss = useServerFn(dismissUploadReverseMatch);
  const [rerunFor, setRerunFor] = useState<{ id: string; name: string } | null>(null);
  const key = ["upload-reverse", batchId];
  const { data, error } = useQuery({ queryKey: key, queryFn: () => read({ data: { batchId } }), retry: false });
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ["upload-results", batchId] }); qc.invalidateQueries({ queryKey: ["lender-portfolio"] }); };
  const search = useMutation({ mutationFn: () => approve({ data: { batchId, selectedIds: selected, maxLookups: selected.length, maxCostCents: selected.length * 30 } }),
    onSuccess: () => { setSelected([]); setConfirming(false); refresh(); }, onError: (e) => { toast.error(e.message); refresh(); } });
  const match = useMutation({ mutationFn: (propertyId: string) => confirm({ data: { propertyId } }),
    onSuccess: (r) => { toast.success(r.status === "waiting_capacity" ? L("Match kept — waiting for capacity", "Coincidencia guardada — esperando capacidad")
      : r.status === "already_in_book" ? L("Property already in your book", "Propiedad ya en tu cartera")
      : L("Home added — property spending remains unapproved", "Casa agregada — gasto pendiente de aprobación")); setProperty(null); refresh(); },
    onError: (e) => { toast.error(e.message); refresh(); } });
  const notThem = useMutation({ mutationFn: (propertyId: string) => dismiss({ data: { propertyId } }),
    onSuccess: () => { toast.success(L("Marked as not this person — nothing was added", "Marcado como otra persona — no se agregó nada")); setProperty(null); refresh(); },
    onError: (e) => { toast.error(e.message); refresh(); } });
  const differentPerson = L("Different person returned for this contact information", "Se devolvió una persona distinta para estos datos de contacto");
  const rerun = useMutation({ mutationFn: (searchId: string) => again({ data: { searchId, maxCostCents: 30 } }),
    onSuccess: () => { setRerunFor(null); refresh(); }, onError: (e) => { toast.error(e.message); setRerunFor(null); refresh(); } });
  if (error) return <p className="mt-4 text-sm text-destructive">{L("Couldn't load owner-search results.", "No se pudieron cargar los resultados.")}</p>;
  if (!data?.enabled) return null;
  const dollars = (n: number) => `$${(n / 100).toFixed(2)}`;
  const contacts = onlyContactId ? data.contacts.filter((c) => c.id === onlyContactId) : data.contacts;
  if (onlyContactId && !contacts.length) return null;
  /** The identifiers an approved search would send for one contact — shown before any approval. */
  const sends = (w: { phone: string | null; email: string | null }) => [w.phone && `${L("phone", "teléfono")} ${w.phone}`, w.email && `${L("email", "correo")} ${w.email}`].filter(Boolean).join(" · ");
  const blocked = (c: { reasonCode: string | null; reason: string | null }) => c.reasonCode === "invalid_identifier"
    ? L(`${c.reason}. Edit the contact to correct it — nothing is sent until it is valid.`, `Corrige el contacto antes de buscar (${c.reason}). No se envía nada hasta que sea válido.`)
    : c.reasonCode === "unresolved" ? L("An earlier search is still held — no new search.", "Una búsqueda anterior sigue retenida — no hay búsqueda nueva.")
    : c.reasonCode === "opted_out" ? L("Opted out", "Excluido")
    : c.reasonCode === "already_searched" ? L("Already searched — a new search needs a phone or email that has never been searched.", "Ya buscado — una búsqueda nueva requiere un teléfono o correo nunca buscado.")
    : c.reason;
  const chosen = data.contacts.filter((c) => selected.includes(c.id));
  const status = (s: string) => ({ matched: L("Matched", "Coincidencia"), no_match: L("No match", "Sin coincidencia"),
    needs_review: L("Needs review", "Requiere revisión"), provider_error: L("Uncertain — held, no retry", "Incierto — retenido, sin reintento"),
    pending: L("Pending — do not retry", "Pendiente — no reintentar"), reserved: L("Reserved — held", "Reservado — retenido"),
    waiting_capacity: L("Waiting for capacity", "Esperando capacidad"), added: L("Added — enrichment approval separate", "Agregado — aprobación separada"),
    already_in_book: L("Already in book", "Ya en tu cartera"),
    not_this_person: L("Not this person — nothing added", "Otra persona — nada agregado") }[s] ?? s);
  return <div className="mt-5 border-t border-border pt-5">
    <h3 className="flex items-center gap-2 font-semibold"><Search className="size-4" />{L("Find owned properties", "Buscar propiedades de contactos")}</h3>
    <ul className="mt-3 divide-y divide-border">
      {contacts.map((c) => <li key={c.id} className="py-3 text-sm">
        <div className="flex items-start gap-3">
          <Checkbox id={`reverse-${c.id}`} aria-label={L(`Select ${c.name}`, `Seleccionar ${c.name}`)}
            checked={selected.includes(c.id)} disabled={!c.eligible || search.isPending || (!selected.includes(c.id) && selected.length >= 10)}
            onCheckedChange={(checked) => setSelected((v) => checked ? [...v, c.id] : v.filter((id) => id !== c.id))} />
          <div className="min-w-0 flex-1">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
              <div className="min-w-0"><label htmlFor={`reverse-${c.id}`} className="break-words font-medium">{c.name}</label>
                <p className="break-words text-xs text-muted-foreground">{[c.phone, c.email].filter(Boolean).join(" · ") || L("No phone or email", "Sin teléfono ni correo")}{c.edited && ` · ${L("edited", "editado")}`}</p></div>
              {!onlyContactId && <Button size="sm" variant="ghost" className="shrink-0" aria-label={L(`Edit ${c.name}`, `Editar ${c.name}`)}
                onClick={() => setEditing({ id: c.id, name: c.name, phone: c.phone, email: c.email })}><Pencil className="mr-1 size-3.5" />{L("Edit", "Editar")}</Button>}
            </div>
            {c.eligible && c.willSend
              ? <p className="mt-1 break-words text-xs font-medium text-foreground">{c.corrected ? L("New search available — will send only: ", "Búsqueda nueva disponible — se enviará solo: ") : L("Ready for owner search — will send: ", "Listo para búsqueda — se enviará: ")}{sends(c.willSend)}</p>
              : (!c.searches.length || c.reasonCode === "invalid_identifier" || c.reasonCode === "unresolved" || c.edited) && <p className={`mt-1 break-words text-xs ${c.reasonCode === "invalid_identifier" ? "font-medium text-destructive" : "text-muted-foreground"}`}>{blocked(c)}</p>}
            {c.searches.map((sr: any) => <div key={sr.id} className="mt-2 rounded-md border border-border p-2">
              <p className="text-xs font-medium">{sr.ownerFilter === "owners_only" ? L("Original search · owners only", "Búsqueda original · solo propietarios") : L("Search · all matched people", "Búsqueda · todas las personas")}
                <span className="ml-1 font-normal text-muted-foreground">— {status(sr.status)}</span></p>
              <p className="mt-1 break-words text-xs text-muted-foreground">{L("Searched as", "Buscado como")}: {[sr.input.name, sr.input.phone, sr.input.email].filter(Boolean).join(" · ")}</p>
              <p className="mt-1 text-xs text-muted-foreground">{sr.estimatedCents === null ? L("Cost uncertain; reserved up to $0.30", "Costo incierto; reservado hasta $0.30")
                : L(`Estimated search cost: ${dollars(sr.estimatedCents)} · not billing-confirmed`, `Costo estimado: ${dollars(sr.estimatedCents)} · no confirmado`)}</p>
              {(sr.persons as any[]).map((p, i) => <div key={i} className="mt-2 text-xs">
                <p className="font-medium">{p.fullName ?? L("Identity uncertain", "Identidad incierta")}
                  <span className="ml-1 font-normal text-muted-foreground">· {p.propertyOwner === true ? L("Provider owner flag: yes (unverified)", "Indicador de propietario: sí (sin verificar)")
                    : p.propertyOwner === false ? L("Provider owner flag: no", "Indicador de propietario: no") : L("Ownership unknown", "Propiedad desconocida")}</span></p>
                <p className="mt-1 text-muted-foreground">{L("Associated addresses — not confirmed owned:", "Direcciones asociadas — no confirmadas como propias:")}</p>
                <ul className="text-muted-foreground">{[p.property?.fullAddress, ...(p.addresses ?? []).map((a: any) => a.fullAddress)]
                  .filter((a, index, all) => a && all.indexOf(a) === index).map((a) => <li key={a}>{a}</li>)}</ul>
              </div>)}
              {sr.properties.length > 0 && <p className="mt-2 text-xs font-medium">{L("Possible owned properties — review required", "Posibles propiedades — requiere revisión")}</p>}
              {sr.properties.map((p: Candidate) => <div key={p.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                <span className="min-w-0 break-words">{p.address}
                  <span className="block text-xs text-muted-foreground">{L("Returned person", "Persona devuelta")}: {p.personName ?? L("no name returned", "sin nombre")}</span>
                  {p.identity === "mismatch" && <span className="block text-xs font-medium text-destructive">{differentPerson}</span>}
                  <span className="block text-xs text-muted-foreground">{status(p.status)}</span></span>
                {["needs_review", "waiting_capacity"].includes(p.status) && <Button size="sm" variant="outline" disabled={match.isPending}
                  onClick={() => setProperty(p)}>{p.status === "waiting_capacity" ? L("Check capacity", "Ver capacidad") : L("Review match", "Revisar coincidencia")}</Button>}
              </div>)}
            </div>)}
            {c.rerunSearchId && <Button size="sm" variant="outline" className="mt-2" disabled={rerun.isPending}
              onClick={() => setRerunFor({ id: c.rerunSearchId!, name: c.name })}>{L("Search again including non-owners · up to $0.30", "Buscar de nuevo con no propietarios · hasta $0.30")}</Button>}
          </div>
        </div>
      </li>)}
    </ul>
    <Button className="mt-3" disabled={!selected.length || search.isPending} onClick={() => setConfirming(true)}>
      <Search className="mr-2 size-4" />{L(`Review ${selected.length} searches · up to ${dollars(selected.length * 30)}`, `Revisar ${selected.length} búsquedas · hasta ${dollars(selected.length * 30)}`)}
    </Button>
    <AlertDialog open={confirming} onOpenChange={setConfirming}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{L("Approve owner-search batch?", "¿Aprobar búsquedas de propietarios?")}</AlertDialogTitle>
        <AlertDialogDescription asChild><div className="space-y-3 text-left text-sm text-muted-foreground">
          <p>{L(`${selected.length} searches. Maximum estimated cost ${dollars(selected.length * 30)}: up to 3 returned people per search at $0.10 per person. This is separate from property enrichment; no property lookup is approved. Billing is not provider-confirmed. Uncertain outcomes stay held without retries.`,
          `${selected.length} búsquedas. Costo máximo estimado ${dollars(selected.length * 30)}: hasta 3 personas por búsqueda a $0.10 cada una. Separado del enriquecimiento; no se aprueban búsquedas de propiedades. Facturación no confirmada. Resultados inciertos retenidos sin reintento.`)}</p>
          <div><p className="font-medium text-foreground">{L("Exactly what will be sent:", "Exactamente lo que se enviará:")}</p>
            <ul className="mt-1 space-y-1">{chosen.map((c) => <li key={c.id} className="break-words"><span className="font-medium text-foreground">{c.name}</span> — {c.willSend ? sends(c.willSend) : L("nothing", "nada")}</li>)}</ul></div>
        </div></AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={search.isPending}>{L("Cancel", "Cancelar")}</AlertDialogCancel>
        <AlertDialogAction disabled={search.isPending} onClick={(e) => { e.preventDefault(); search.mutate(); }}>{L("Approve searches", "Aprobar búsquedas")}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    <AlertDialog open={!!rerunFor} onOpenChange={(v) => { if (!v) setRerunFor(null); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{L(`Search ${rerunFor?.name ?? ""} again?`, `¿Buscar a ${rerunFor?.name ?? ""} de nuevo?`)}</AlertDialogTitle>
        <AlertDialogDescription>{L("One new search including people not flagged as owners. Maximum estimated cost $0.30 (up to 3 people at $0.10). The original result is kept. Allowed once; no property lookup is approved. Non-owner addresses stay associated only and in review.",
          "Una búsqueda nueva que incluye personas no marcadas como propietarias. Costo máximo estimado $0.30 (hasta 3 personas a $0.10). Se conserva el resultado original. Solo una vez; no se aprueban búsquedas de propiedades. Las direcciones de no propietarios quedan solo asociadas y en revisión.")}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={rerun.isPending}>{L("Cancel", "Cancelar")}</AlertDialogCancel>
        <AlertDialogAction disabled={rerun.isPending} onClick={(e) => { e.preventDefault(); if (rerunFor) rerun.mutate(rerunFor.id); }}>{L("Approve one search", "Aprobar una búsqueda")}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    <AlertDialog open={!!property} onOpenChange={(v) => { if (!v) setProperty(null); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{property?.identity === "mismatch" ? differentPerson : L("Review this property match", "Revisar esta coincidencia")}</AlertDialogTitle>
        <AlertDialogDescription asChild><div className="space-y-3 text-left text-sm text-muted-foreground">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
            <dt>{L("Original contact", "Contacto original")}</dt>
            <dd className="break-words font-medium text-foreground">{property?.contactName ?? L("No name on file", "Sin nombre")}</dd>
            <dt>{L("Returned person", "Persona devuelta")}</dt>
            <dd className="break-words font-medium text-foreground">{property?.personName ?? L("No name returned", "Sin nombre devuelto")}</dd>
            <dt>{L("Candidate address", "Dirección candidata")}</dt>
            <dd className="break-words font-medium text-foreground">{property?.address}</dd>
            <dt>{L("Ownership", "Propiedad")}</dt>
            <dd className="break-words text-foreground">{property?.ownerFlag === true
              ? L("Provider-reported owner: the returned person — not independently verified", "Propietario según el proveedor: la persona devuelta — sin verificación independiente")
              : L("Ownership not reported", "Propiedad no reportada")}</dd>
          </dl>
          {property?.identity === "mismatch"
            ? <p className="font-medium text-destructive">{L("The returned record names a different person than your uploaded contact. This property stays unassociated and nothing is added to your contact.",
                "El registro devuelto nombra a una persona distinta de tu contacto. Esta propiedad queda sin asociar y no se agrega nada a tu contacto.")}</p>
            : property?.identity === "match"
              ? <p>{L("The names are similar, which is not proof of identity. Confirm only after reviewing identity and ownership.", "Los nombres son similares, lo cual no prueba la identidad. Confirma solo tras revisar identidad y propiedad.")}</p>
              : <p className="font-medium text-foreground">{L("The returned name does not clearly identify your contact. Confirm only if you know this is the same person; otherwise leave it for review.",
                  "El nombre devuelto no identifica claramente a tu contacto. Confirma solo si sabes que es la misma persona; si no, déjalo en revisión.")}</p>}
          {property?.identity !== "mismatch" && <p>{L("Duplicate properties will not be added. Without capacity, the match stays waiting. Any paid property enrichment needs another approval.",
            "No se agregarán duplicados. Sin capacidad, la coincidencia espera. El enriquecimiento pagado requiere otra aprobación.")}</p>}
        </div></AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={match.isPending || notThem.isPending}>{L("Leave for review", "Dejar en revisión")}</AlertDialogCancel>
        <Button variant="outline" disabled={match.isPending || notThem.isPending} onClick={() => { if (property) notThem.mutate(property.id); }}>{L("Not this person", "No es esta persona")}</Button>
        {property?.identity !== "mismatch" && <AlertDialogAction disabled={match.isPending || notThem.isPending} onClick={(e) => { e.preventDefault(); if (property) match.mutate(property.id); }}>{L("Confirm association", "Confirmar asociación")}</AlertDialogAction>}</AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    <ContactEditDialog contact={editing} onClose={() => setEditing(null)} onSaved={() => { setSelected([]); refresh(); }} />
  </div>;
}