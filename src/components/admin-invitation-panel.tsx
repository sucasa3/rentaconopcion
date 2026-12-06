import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createInvitationCampaign, importFirmList, listInvitationCampaigns, saveInvitationDetails, setInvitationState,
} from "@/lib/invitation-campaign.functions";
import { InvitationListUpload } from "@/components/invitation-list-upload";

const STATUS: Record<string, string> = {
  eligible: "Reserved", linked: "Also on another list", duplicate: "Duplicate", review: "Needs review",
  suppressed: "Opted out", invalid: "Incomplete", waiting_capacity: "Waiting for capacity", repeat: "Already imported",
};
const REASON: Record<string, string> = {
  opted_out: "Opted out", missing_email: "Missing or invalid email", missing_address: "Missing address",
  not_in_agent_book: "Not in that agent's book", campaign_full: "Campaign is full",
  same_address_different_email: "Same address, different email", same_email_different_address: "Same email, different address",
  same_household_other_source: "Same household on another list", same_household_same_source: "Listed twice",
};
const input = "w-full rounded-xl border border-border bg-background px-3 py-2 text-base sm:text-sm";
const btn = "rounded-full border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50";

type Campaign = Awaited<ReturnType<typeof listInvitationCampaigns>>[number];

export function AdminInvitationPanel() {
  const qc = useQueryClient();
  const list = useServerFn(listInvitationCampaigns);
  const create = useServerFn(createInvitationCampaign);
  const [form, setForm] = useState({ firmName: "", name: "", capacity: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const { data: campaigns, isPending } = useQuery({ queryKey: ["invitation-campaigns"], queryFn: () => list() });
  const refresh = () => qc.invalidateQueries({ queryKey: ["invitation-campaigns"] });
  const createMut = useMutation({
    mutationFn: () => create({ data: { firmName: form.firmName, name: form.name, capacity: Number(form.capacity) } }),
    onSuccess: () => { setForm({ firmName: "", name: "", capacity: "" }); setMsg(null); refresh(); },
    onError: (e) => setMsg((e as Error).message),
  });

  return (
    <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
      <h2 className="text-base font-semibold">Invitation campaigns</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Review only. Sending is switched off: nothing here emails, texts, charges or looks up a home.
      </p>

      <form className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_8rem_auto]" onSubmit={(e) => { e.preventDefault(); createMut.mutate(); }}>
        <input className={input} placeholder="Firm name" aria-label="Firm name" value={form.firmName} onChange={(e) => setForm({ ...form, firmName: e.target.value })} />
        <input className={input} placeholder="Campaign name" aria-label="Campaign name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className={input} placeholder="Households" aria-label="Household capacity" inputMode="numeric" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value.replace(/\D/g, "") })} />
        <button className={btn} disabled={createMut.isPending || !form.firmName.trim() || !form.name.trim() || !Number(form.capacity)}>Create draft</button>
      </form>
      {msg && <p className="mt-2 text-xs text-destructive">{msg}</p>}

      {isPending ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
        : !campaigns?.length ? <p className="mt-4 text-sm text-muted-foreground">No invitation campaigns yet.</p>
        : <div className="mt-5 space-y-6">{campaigns.map((c) => <CampaignCard key={c.id} c={c} onChange={refresh} />)}</div>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-2xl border border-border p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function CampaignCard({ c, onChange }: { c: Campaign; onChange: () => void }) {
  const save = useServerFn(saveInvitationDetails);
  const setState = useServerFn(setInvitationState);
  const importFn = useServerFn(importFirmList);
  const [details, setDetails] = useState({ senderName: c.senderName, replyTo: c.replyTo, language: c.language });
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const fail = (e: unknown) => setNote((e as Error).message);
  const changed = details.senderName !== c.senderName || details.replyTo !== c.replyTo || details.language !== c.language;

  const saveMut = useMutation({ mutationFn: () => save({ data: { id: c.id, ...details } }), onSuccess: () => { setNote("Saved. Approval is needed again after any change."); onChange(); }, onError: fail });
  const stateMut = useMutation({ mutationFn: (state: "approved" | "paused") => setState({ data: { id: c.id, state } }), onSuccess: () => { setNote(null); onChange(); }, onError: fail });
  const importMut = useMutation({
    mutationFn: () => importFn({ data: { id: c.id, text } }),
    onSuccess: (r) => {
      setText("");
      setNote(`${r.rows} rows read: ${Object.entries(r.outcomes).map(([k, n]) => `${n} ${(STATUS[k] ?? k).toLowerCase()}`).join(", ") || "nothing new"}.`);
      onChange();
    },
    onError: fail,
  });
  const s = c.summary;
  const by = (k: string) => s.by_status[k] ?? 0;
  const reasons = Object.entries(s.reasons);

  return (
    <section className="rounded-2xl border border-border p-4" aria-label={c.name}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{c.name}</h3>
          <p className="text-xs text-muted-foreground">{c.firmName} · copy {c.copyVersion ?? "—"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium capitalize">{c.state}</span>
          {c.state !== "approved" && <button className={btn} disabled={stateMut.isPending || changed} onClick={() => stateMut.mutate("approved")}>{c.state === "paused" ? "Resume" : "Approve"}</button>}
          {c.state === "approved" && <button className={btn} disabled={stateMut.isPending} onClick={() => stateMut.mutate("paused")}>Pause</button>}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Imported rows" value={s.imported_rows} />
        <Stat label="Unique households" value={s.unique_households} />
        <Stat label="Reserved / capacity" value={`${s.unique_households} / ${s.capacity}`} />
        <Stat label="Remaining" value={s.remaining} />
        <Stat label="On more than one list" value={by("linked") + by("duplicate")} />
        <Stat label="Needs review" value={by("review")} />
        <Stat label="Opted out" value={by("suppressed")} />
        <Stat label="Waiting for capacity" value={by("waiting_capacity")} />
        <Stat label="Invitations accepted" value={s.invitations_accepted} />
        <Stat label="Reminders accepted" value={s.reminders_accepted} />
        <Stat label="Claims" value={s.claims} />
        <Stat label="Activations" value={s.activations} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        From the firm: {s.by_source["firm"] ?? 0} · From agents: {s.by_source["agent"] ?? 0}
        {reasons.length > 0 && <> · Not reserved: {reasons.map(([k, n]) => `${REASON[k] ?? k} (${n})`).join(", ")}</>}
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_10rem_auto]">
        <input className={input} aria-label="Sender name" placeholder="Sender name" value={details.senderName} onChange={(e) => setDetails({ ...details, senderName: e.target.value })} />
        <input className={input} aria-label="Reply-to email" placeholder="Reply-to email" value={details.replyTo} onChange={(e) => setDetails({ ...details, replyTo: e.target.value })} />
        <select className={input} aria-label="Language" value={details.language} onChange={(e) => setDetails({ ...details, language: e.target.value as Campaign["language"] })}>
          <option value="recipient">Recipient's language</option>
          <option value="en">English</option>
          <option value="es">Spanish</option>
        </select>
        <button className={btn} disabled={saveMut.isPending || !changed} onClick={() => saveMut.mutate()}>Save details</button>
      </div>

      <InvitationListUpload campaignId={c.id} campaignName={c.name} language={c.language} statusLabel={STATUS} reasonLabel={REASON} onImported={onChange} />

      <details className="mt-3">
        <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Or type rows in by hand</summary>
      <div className="mt-2">
        <label className="text-xs font-medium" htmlFor={`rows-${c.id}`}>Rows to add</label>
        <textarea id={`rows-${c.id}`} className={`${input} mt-1 h-24 font-mono`} placeholder="name, email, address, city, state, zip, language" value={text} onChange={(e) => setText(e.target.value)} />
        <button className={`${btn} mt-2`} disabled={importMut.isPending || text.trim().length < 3} onClick={() => importMut.mutate()}>
          {importMut.isPending ? "Checking…" : "Add rows (no messages sent)"}
        </button>
      </div>
      </details>
      {note && <p className="mt-2 text-xs text-muted-foreground" role="status">{note}</p>}

      {c.recipients.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr><th className="px-2 py-2 font-medium">Name</th><th className="px-2 py-2 font-medium">Email</th><th className="px-2 py-2 font-medium">List</th><th className="px-2 py-2 font-medium">Result</th></tr>
            </thead>
            <tbody>
              {c.recipients.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-2 py-2 font-medium">{r.name || "—"}</td>
                  <td className="px-2 py-2 text-muted-foreground">{r.email || "—"}</td>
                  <td className="px-2 py-2 text-muted-foreground">{r.source === "firm" ? "Firm" : "Agent"}</td>
                  <td className="px-2 py-2 text-muted-foreground">{STATUS[r.status] ?? r.status}{r.reason && r.status !== "linked" && r.status !== "duplicate" ? ` — ${REASON[r.reason] ?? r.reason}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {s.imported_rows > c.recipients.length && <p className="mt-2 text-xs text-muted-foreground">Showing the latest {c.recipients.length} of {s.imported_rows} rows.</p>}
        </div>
      )}
    </section>
  );
}
