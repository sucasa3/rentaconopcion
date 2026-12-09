import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createInvitationCampaign, getInvitationSetupOptions, importFirmList, listInvitationCampaigns, saveInvitationDetails,
  saveInvitationSetup, setInvitationState, setOfficeAuthorizedUser, type OfficeType,
} from "@/lib/invitation-campaign.functions";
import { InvitationListUpload } from "@/components/invitation-list-upload";
import { AdminPackagePurchases } from "@/components/admin-package-purchases";

const STATUS: Record<string, string> = {
  eligible: "Reserved", linked: "Also on another list", duplicate: "Duplicate", review: "Needs review",
  suppressed: "Opted out", invalid: "Incomplete", waiting_capacity: "Waiting for capacity", repeat: "Already imported",
};
const REASON: Record<string, string> = {
  opted_out: "Opted out", missing_email: "Missing or invalid email", missing_address: "Missing address",
  not_in_agent_book: "Not in that agent's book", campaign_full: "Intake limit reached",
  same_address_different_email: "Same address, different email", same_email_different_address: "Same email, different address",
  same_household_other_source: "Same household on another list", same_household_same_source: "Listed twice",
};
const input = "w-full rounded-xl border border-border bg-background px-3 py-2 text-base sm:text-sm";
const btn = "rounded-full border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50";

type Campaign = Awaited<ReturnType<typeof listInvitationCampaigns>>[number];
type Options = Awaited<ReturnType<typeof getInvitationSetupOptions>>;
const NOT_COUNTED: Record<string, string> = { allowance_reached: "activation allowance reached", term_ended: "term ended" };
const day = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" }) : "—");

export function AdminInvitationPanel() {
  const qc = useQueryClient();
  const list = useServerFn(listInvitationCampaigns);
  const create = useServerFn(createInvitationCampaign);
  const [form, setForm] = useState({ firmName: "", name: "", capacity: "" });
  const [msg, setMsg] = useState<string | null>(null);
  const { data: campaigns, isPending } = useQuery({ queryKey: ["invitation-campaigns"], queryFn: () => list() });
  const options = useServerFn(getInvitationSetupOptions);
  const { data: setupOptions } = useQuery({ queryKey: ["invitation-setup-options"], queryFn: () => options() });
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
        <input className={input} placeholder="Intake limit" aria-label="Intake limit (households that can be listed)" inputMode="numeric" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value.replace(/\D/g, "") })} />
        <button className={btn} disabled={createMut.isPending || !form.firmName.trim() || !form.name.trim() || !Number(form.capacity)}>Create draft</button>
      </form>
      {msg && <p className="mt-2 text-xs text-destructive">{msg}</p>}

      <AdminPackagePurchases onChange={refresh} />

      {isPending ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
        : !campaigns?.length ? <p className="mt-4 text-sm text-muted-foreground">No invitation campaigns yet.</p>
        : <div className="mt-5 space-y-6">{campaigns.map((c) => <CampaignCard key={c.id} c={c} options={setupOptions} onChange={refresh} />)}</div>}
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

function OfficeSetup({ c, options, onChange }: { c: Campaign; options: Options | undefined; onChange: () => void }) {
  const saveSetup = useServerFn(saveInvitationSetup);
  const setUser = useServerFn(setOfficeAuthorizedUser);
  const start = { officeType: (c.officeType ?? "") as OfficeType | "", lenderOrgId: c.lenderOrgId ?? "", packageKey: c.packageKey ?? "", launchDate: c.launchDate ?? "", intakeLimit: String(c.capacity), wave: c.currentWave };
  const [f, setF] = useState(start);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const fail = (e: unknown) => setNote((e as Error).message);
  const pkg = options?.packages.find((p) => p.key === f.packageKey);
  const changed = (Object.keys(start) as (keyof typeof start)[]).some((k) => start[k] !== f[k]);
  const saveMut = useMutation({
    mutationFn: () => saveSetup({ data: {
      id: c.id, officeType: f.officeType || null, lenderOrgId: f.officeType === "lender" && f.lenderOrgId ? f.lenderOrgId : null,
      packageKey: f.packageKey || null, launchDate: f.launchDate || null, intakeLimit: Number(f.intakeLimit) || 0, wave: f.wave,
    } }),
    onSuccess: () => { setNote("Saved."); onChange(); }, onError: fail,
  });
  const userMut = useMutation({
    mutationFn: (v: { email?: string; removeUserId?: string }) => setUser({ data: { id: c.id, ...v } }),
    onSuccess: () => { setEmail(""); setNote(null); onChange(); }, onError: fail,
  });
  const label = "text-[11px] font-medium text-muted-foreground";

  return (
    <div className="mt-4 rounded-2xl bg-muted/40 p-3">
      <p className="text-xs font-semibold">Office and package</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <label className={label}>Office type
          <select className={`${input} mt-1`} value={f.officeType} onChange={(e) => setF({ ...f, officeType: e.target.value as OfficeType | "" })}>
            <option value="">Not set — needs review</option>
            <option value="lender">Lender branch</option>
            <option value="title">Title company</option>
            <option value="attorney">Closing attorney</option>
          </select>
        </label>
        {f.officeType === "lender" && (
          <label className={label}>Lender organization
            <select className={`${input} mt-1`} value={f.lenderOrgId} onChange={(e) => setF({ ...f, lenderOrgId: e.target.value })}>
              <option value="">Not linked</option>
              {options?.lenderOrgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
        )}
        <label className={label}>Package
          <select className={`${input} mt-1`} value={f.packageKey} onChange={(e) => setF({ ...f, packageKey: e.target.value })}>
            <option value="">Not set — needs review</option>
            {options?.packages.map((p) => (
              <option key={p.key} value={p.key}>{p.name} — ${(p.priceCents / 100).toLocaleString("en-US")} · {p.activations.toLocaleString("en-US")} activations · {p.waves === 1 ? "1 wave" : `${p.waves} waves`}</option>
            ))}
          </select>
        </label>
        <label className={label}>Agreed launch date
          <input type="date" className={`${input} mt-1`} value={f.launchDate} onChange={(e) => setF({ ...f, launchDate: e.target.value })} />
        </label>
        <label className={label}>Intake limit (households listed)
          <input className={`${input} mt-1`} inputMode="numeric" value={f.intakeLimit} onChange={(e) => setF({ ...f, intakeLimit: e.target.value.replace(/\D/g, "") })} />
        </label>
        <label className={label}>Invitation wave
          <select className={`${input} mt-1`} value={f.wave} onChange={(e) => setF({ ...f, wave: Number(e.target.value) })}>
            {Array.from({ length: Math.max(pkg?.waves ?? 1, c.currentWave) }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n} disabled={n < c.currentWave}>Wave {n}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button className={btn} disabled={saveMut.isPending || !changed || f.intakeLimit === ""} onClick={() => saveMut.mutate()}>Save office and package</button>
        <p className="min-w-0 text-xs text-muted-foreground">
          Term ends {day(c.expiresOn)} ({c.termStartsOn ? `12 months from purchase on ${day(c.termStartsOn)}; the launch date is scheduling only` : "12 months after launch"}).
          {c.officeType === "lender" && <> Borrower review: {c.reviewUsed} of {c.reviewAllowed} records used.</>}
          {c.officeType === "lender" && c.packageKey && !c.lenderOrgId && <> Link a lender organization to give the branch its two staff users.</>}
        </p>
      </div>

      <div className="mt-3 border-t border-border pt-3">
        <p className={label}>
          {c.officeType === "lender" ? "Totals are visible to members of the linked lender organization. Extra people who may see this office's totals:" : "People who may see this office's totals (invited and activated counts only):"}
        </p>
        {c.authorized.length > 0 && (
          <ul className="mt-1 space-y-1 text-sm">
            {c.authorized.map((a) => (
              <li key={a.userId} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-all">{a.email}</span>
                <button className={btn} disabled={userMut.isPending} onClick={() => userMut.mutate({ removeUserId: a.userId })}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
          <input className={input} type="email" aria-label="Email of the person to authorize" placeholder="Email of an existing SuCasa account" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className={btn} disabled={userMut.isPending || !email.trim()} onClick={() => userMut.mutate({ email: email.trim() })}>Authorize</button>
        </div>
      </div>
      {note && <p className="mt-2 text-xs text-muted-foreground" role="status">{note}</p>}
    </div>
  );
}

function CampaignCard({ c, options, onChange }: { c: Campaign; options: Options | undefined; onChange: () => void }) {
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
          {(!c.officeType || !c.packageKey) && <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-medium text-destructive">Needs assignment</span>}
          {s.term_ended && <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">Term ended</span>}
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium capitalize">{c.state}</span>
          {c.state !== "approved" && <button className={btn} disabled={stateMut.isPending || changed} onClick={() => stateMut.mutate("approved")}>{c.state === "paused" ? "Resume" : "Approve"}</button>}
          {c.state === "approved" && <button className={btn} disabled={stateMut.isPending} onClick={() => stateMut.mutate("paused")}>Pause</button>}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Imported rows" value={s.imported_rows} />
        <Stat label="Unique households" value={s.unique_households} />
        <Stat label="Listed / intake limit" value={`${s.unique_households} / ${s.capacity}`} />
        <Stat label="Intake remaining" value={s.remaining} />
        <Stat label="On more than one list" value={by("linked") + by("duplicate")} />
        <Stat label="Needs review" value={by("review")} />
        <Stat label="Opted out" value={by("suppressed")} />
        <Stat label="Waiting for intake room" value={by("waiting_capacity")} />
        <Stat label="Invitations accepted" value={s.invitations_accepted} />
        <Stat label="Reminders accepted" value={s.reminders_accepted} />
        <Stat label="Claims" value={s.claims} />
        <Stat label="Activations / allowance" value={`${s.activations} / ${s.activation_allowance ?? "—"}`} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {s.activation_allowance == null
          ? "No package yet: listing homeowners works as before, and no activation allowance is applied until Admin chooses a package."
          : <>Listing homeowners uses the intake limit only. An activation counts when a homeowner completes it: {s.activations_remaining} of {s.activation_allowance} left.</>}
        {Object.entries(s.not_counted).map(([k, n]) => <span key={k}> · {n} not counted ({NOT_COUNTED[k] ?? k}; their home entries are saved)</span>)}
        {s.waves > 1 && <> · Wave {s.current_wave} of {s.waves}: {Object.entries(s.by_wave).map(([w, n]) => `wave ${w} — ${n} listed`).join(", ") || "none listed"} (one shared allowance)</>}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        From the firm: {s.by_source["firm"] ?? 0} · From agents: {s.by_source["agent"] ?? 0}
        {reasons.length > 0 && <> · Not reserved: {reasons.map(([k, n]) => `${REASON[k] ?? k} (${n})`).join(", ")}</>}
      </p>

      <OfficeSetup key={`${c.officeType}|${c.lenderOrgId}|${c.packageKey}|${c.launchDate}|${c.capacity}|${c.currentWave}`} c={c} options={options} onChange={onChange} />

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
