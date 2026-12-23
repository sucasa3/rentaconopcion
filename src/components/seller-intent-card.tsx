import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useUserId } from "@/hooks/use-user-id";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/lib/i18n";
import { topics, topicNames, type Topic } from "@/lib/private-requests";
import { getRequestOptions, requestHelp, withdrawHelp, getHelpInbox } from "@/lib/private-requests.functions";

export function SellerIntentCard() {
  const user = useUserId();
  const { language } = useLanguage();
  const es = language === "es";
  const options = useServerFn(getRequestOptions);
  const send = useServerFn(requestHelp);
  const cancel = useServerFn(withdrawHelp);
  const [recipient, choose] = useState("");
  const [topic, select] = useState<Topic | "">("");
  const [permission, permit] = useState("");
  const query = useQuery({
    queryKey: ["private-request-options", user], enabled: !!user, gcTime: 0,
    queryFn: () => options(), retry: false,
  });
  const choices = query.data?.choices ?? [];
  const key = (c: typeof choices[number]) => [user, c.source_kind, c.source_id, c.org_id, c.recipient_id].join("/");
  const selected = choices.find(c => key(c) === recipient);
  const signature = JSON.stringify([recipient, selected?.professional, selected?.company, topic]);
  const allowed = !!selected && !!topic && permission === signature;
  const action = useMutation({
    mutationFn: async (withdrawId: string | null) => {
      if (withdrawId) return cancel({ data: { id: withdrawId } });
      if (!selected || !topic || !allowed) throw new Error("Permission required");
      const { source_kind, source_id, org_id, recipient_id } = selected;
      return send({ data: { source_kind, source_id, org_id, recipient_id, topic, consent: true } });
    },
    onSuccess: async () => {
      permit(""); choose(""); select("");
      await query.refetch();
    },
  });
  if (!user || (!choices.length && !query.data?.open.length)) return null;
  return (
    <section className="space-y-3 rounded-3xl border border-border bg-card p-5">
      <h3 className="font-semibold">{es ? "¿Quieres hablar con un profesional?" : "Would you like to talk to a professional?"}</h3>
      {!!choices.length && <fieldset className="space-y-3" disabled={action.isPending}>
        <p className="text-sm text-muted-foreground">{es
          ? "Tú decides a quién pedir ayuda. Tu perfil, dirección, documentos y conversaciones siguen siendo privados."
          : "You choose who to ask. This request keeps your profile, address, documents and conversations private."}</p>
        <select className="w-full rounded-lg border bg-background p-2" aria-label={es ? "Profesional" : "Professional"}
          value={recipient} onChange={e => { choose(e.target.value); permit(""); }}>
          <option value="">{es ? "Elige un profesional" : "Choose a professional"}</option>
          {choices.map(c => <option key={key(c)} value={key(c)}>{c.professional} · {c.company} ({c.source_kind === "gift" ? (es ? "regalo" : "gift") : (es ? "contacto" : "contact")})</option>)}
        </select>
        <select className="w-full rounded-lg border bg-background p-2" aria-label={es ? "Tema" : "Topic"}
          value={topic} onChange={e => { select(e.target.value as Topic | ""); permit(""); }}>
          <option value="">{es ? "Elige un tema" : "Choose a topic"}</option>
          {topics.map(t => <option key={t} value={t}>{topicNames[t][es ? 1 : 0]}</option>)}
        </select>
        {selected && topic && <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={allowed} onChange={e => permit(e.target.checked ? signature : "")} />
          {es
            ? `Quiero que ${selected.professional} vea mi solicitud sobre «${topicNames[topic][1]}» junto al nombre que ya tiene y me contacte sobre este tema.`
            : `I want ${selected.professional} to see my request about “${topicNames[topic][0]}” with the name they already have and contact me about this topic.`}
        </label>}
        <Button type="button" disabled={!allowed} onClick={() => action.mutate(null)}>{es ? "Enviar solicitud" : "Send request"}</Button>
      </fieldset>}
      {action.isError && <p role="alert">{es ? "No se pudo guardar el cambio." : "Could not save the change."}</p>}
      {action.isSuccess && <p role="status">{action.variables ? (es ? "Solicitud retirada." : "Request withdrawn.") : (es ? "Solicitud enviada." : "Request sent.")}</p>}
      {query.data?.open.map(r => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
          <span>{r.professional ?? (es ? "No disponible" : "Unavailable")} · {topicNames[r.topic][es ? 1 : 0]}</span>
          <Button type="button" variant="outline" disabled={action.isPending} onClick={() => action.mutate(r.id)}>{es ? "Retirar solicitud" : "Withdraw request"}</Button>
        </div>
      ))}
      {!!query.data?.open.length && <p className="text-xs text-muted-foreground">{es ? "Retirarla la quita del panel. Es posible que ya se haya leído." : "Withdrawing removes the request from their dashboard. They may already have seen it."}</p>}
    </section>
  );
}

export function RequestInbox({ workspace, orgId }: { workspace: "agent" | "lender"; orgId?: string }) {
  const user = useUserId();
  const { language } = useLanguage();
  const es = language === "es";
  const inbox = useServerFn(getHelpInbox);
  const query = useQuery({
    queryKey: ["professional-request-inbox", user, workspace, orgId], enabled: !!user,
    queryFn: () => inbox({ data: { workspace, orgId } }), gcTime: 0, retry: false,
    refetchOnWindowFocus: true, refetchInterval: 60_000,
  });
  if (!user || query.isError || !query.data?.length) return null;
  return <section className="mb-4 rounded-xl border border-primary/30 p-3 text-sm" aria-live="polite">
    <h3 className="font-semibold">{es ? "Solicitudes de propietarios" : "Homeowner requests"} ({query.data.length})</h3>
    <p className="text-xs text-muted-foreground">{es ? "Responde solo sobre el tema solicitado y respeta las preferencias de contacto." : "Respond only about the requested topic and respect contact preferences."}</p>
    {query.data.map(r => <p key={r.id} className="mt-2 break-words">
      <strong>{r.name ?? (es ? "Propietario" : "Homeowner")}</strong> · {r.company} · {topicNames[r.topic][es ? 1 : 0]} · {new Date(r.requestedAt).toLocaleDateString(es ? "es-US" : "en-US")}
    </p>)}
  </section>;
}
