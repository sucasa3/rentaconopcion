import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { updateContactOnly } from "@/lib/staged-contacts.functions";
import { CONTACT_EDIT_MESSAGES, validateContactEdit, type ContactEditCode } from "@/lib/staged-contacts";
import { useLanguage } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type EditableContact = { id: string; name: string; phone: string | null; email: string | null };

/** Corrects a contact that has no property linked. Saving never searches or spends. */
export function ContactEditDialog({ contact, onClose, onSaved }: {
  contact: EditableContact | null; onClose: () => void; onSaved: (saved: EditableContact) => void;
}) {
  const { language } = useLanguage();
  const L = (en: string, es: string) => (language === "es" ? es : en);
  const save = useServerFn(updateContactOnly);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState<ContactEditCode | null>(null);
  useEffect(() => {
    if (!contact) return;
    setName(contact.name === "—" ? "" : contact.name); setPhone(contact.phone ?? ""); setEmail(contact.email ?? ""); setProblem(null);
  }, [contact]);
  const message = (code: ContactEditCode) => CONTACT_EDIT_MESSAGES[code][language === "es" ? "es" : "en"];
  const mutation = useMutation({
    mutationFn: () => save({ data: { stagedId: contact!.id, name, phone, email } }),
    onSuccess: (r) => {
      if (!r.ok) { setProblem(r.code); return; }
      toast.success(L("Contact saved — no search was run", "Contacto guardado — no se hizo ninguna búsqueda"));
      onSaved({ id: contact!.id, name: r.name, phone: r.phone, email: r.email }); onClose();
    },
    onError: () => setProblem("save_failed"),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateContactEdit({ name, phone, email });
    if (!check.ok) { setProblem(check.code); return; }
    setProblem(null); mutation.mutate();
  };
  const field = (code: ContactEditCode[]) => (problem && code.includes(problem) ? true : undefined);
  return (
    <Dialog open={!!contact} onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{L("Edit contact", "Editar contacto")}</DialogTitle>
          <DialogDescription>
            {L("Saving only updates this contact. It doesn't run a search or cost anything — any new owner search needs its own approval.",
              "Guardar solo actualiza este contacto. No hace búsquedas ni genera costos — cualquier búsqueda nueva requiere su propia aprobación.")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="contact-edit-name">{L("Name", "Nombre")}</Label>
            <Input id="contact-edit-name" className="text-base" value={name} maxLength={160} aria-invalid={field(["name_required"])}
              onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-edit-phone">{L("Phone", "Teléfono")}</Label>
            <Input id="contact-edit-phone" className="text-base" type="tel" inputMode="tel" value={phone} maxLength={40}
              aria-invalid={field(["invalid_phone"])} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact-edit-email">{L("Email", "Correo")}</Label>
            <Input id="contact-edit-email" className="text-base" type="text" inputMode="email" autoCapitalize="none" value={email} maxLength={320}
              aria-invalid={field(["invalid_email", "multiple_emails"])} onChange={(e) => setEmail(e.target.value)} />
            <p className="text-xs text-muted-foreground">{L("One email address only.", "Solo un correo.")}</p>
          </div>
          {problem && <p role="alert" className="text-sm font-medium text-destructive">{message(problem)}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>{L("Cancel", "Cancelar")}</Button>
            <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? L("Saving…", "Guardando…") : L("Save contact", "Guardar contacto")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
