import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { assignPackagePurchaseOffice, listPackagePurchases, retryPackageOnboardingEmail } from "@/lib/christmas-package.functions";
import { formatDay, formatMoney, packageCopy } from "@/lib/christmas-package";

type Data = Awaited<ReturnType<typeof listPackagePurchases>>;
type Purchase = Data["orders"][number];
const btn = "rounded-full border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50";
const pill = "rounded-full px-2.5 py-1 text-xs font-medium";
const PAYMENT: Record<Purchase["status"], string> = { paid: "Paid", failed: "Payment failed", expired: "Checkout expired" };
const EMAIL: Record<Purchase["emailStatus"], string> = { pending: "Onboarding email not sent yet", sending: "Onboarding email sending", sent: "Onboarding email sent", failed: "Onboarding email failed", suppressed: "Onboarding email blocked" };
const types = packageCopy("en").form.types;

function PurchaseRow({ o, offices, onChange }: { o: Purchase; offices: Data["offices"]; onChange: () => void }) {
  const retry = useServerFn(retryPackageOnboardingEmail);
  const assign = useServerFn(assignPackagePurchaseOffice);
  const [firmId, setFirmId] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const retryMut = useMutation({
    mutationFn: () => retry({ data: { id: o.id } }),
    onSuccess: (r) => { setMsg(r.result === "sent" ? null : r.result === "skipped" ? "Already sent or still sending — nothing was sent again." : "The email still could not be sent."); onChange(); },
    onError: (e) => setMsg((e as Error).message),
  });
  const assignMut = useMutation({
    mutationFn: () => assign({ data: { id: o.id, firmId } }),
    onSuccess: () => { setFirmId(""); setMsg(null); onChange(); },
    onError: (e) => setMsg((e as Error).message),
  });
  const emailProblem = o.status === "paid" && (o.emailStatus === "failed" || o.emailStatus === "suppressed" || o.emailStatus === "pending");
  const others = offices.filter((f) => f.id !== o.firmId);
  return (
    <li className="rounded-2xl border border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 break-words text-sm font-semibold">{o.officeName} · {o.packageName}</p>
        <span className={`${pill} ${o.status === "paid" ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>{PAYMENT[o.status]}</span>
        {o.test && <span className={`${pill} bg-muted`}>Test payment</span>}
        {o.status === "paid" && <span className={`${pill} ${o.emailStatus === "sent" ? "bg-muted" : "bg-destructive/10 text-destructive"}`}>{EMAIL[o.emailStatus]}</span>}
      </div>
      <p className="mt-2 break-words text-xs text-muted-foreground">
        {o.buyerName} · {o.buyerEmail} · {types[o.officeType]} · {formatMoney(o.amountCents)} · {o.language === "es" ? "Spanish" : "English"}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {o.startsOn && o.serviceThrough
          ? <>Service {formatDay(o.startsOn, "en")} through {formatDay(o.serviceThrough, "en")} (12 months from payment).</>
          : <>No term: payment was not completed.</>}
        {o.campaignName ? <> Campaign: <span className="font-medium text-foreground">{o.campaignName}</span>{o.firmName ? <> · Office: {o.firmName}</> : null}.</> : null}
      </p>
      {o.existingLenderOrgs.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">This email already belongs to: {o.existingLenderOrgs.join(", ")}. Link the office to it in the campaign's office setup below if it is the same branch.</p>
      )}
      {o.emailError && o.emailStatus !== "sent" && <p className="mt-1 break-words text-xs text-destructive">{o.emailError}</p>}
      {o.status === "paid" && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {emailProblem && <button className={btn} disabled={retryMut.isPending} onClick={() => retryMut.mutate()}>{retryMut.isPending ? "Sending…" : "Send onboarding email again"}</button>}
          {others.length > 0 && (
            <>
              <select aria-label="Move to an existing office" className="min-w-0 max-w-full rounded-xl border border-border bg-background px-3 py-1.5 text-base sm:text-xs" value={firmId} onChange={(e) => setFirmId(e.target.value)}>
                <option value="">Move to an existing office…</option>
                {others.map((f) => <option key={f.id} value={f.id}>{f.name} ({types[f.officeType]})</option>)}
              </select>
              <button className={btn} disabled={!firmId || assignMut.isPending} onClick={() => assignMut.mutate()}>Move</button>
            </>
          )}
        </div>
      )}
      {msg && <p className="mt-2 text-xs text-destructive">{msg}</p>}
    </li>
  );
}

/** Paid and failed Christmas package purchases, with onboarding email status and the campaign each one created. */
export function AdminPackagePurchases({ onChange }: { onChange: () => void }) {
  const qc = useQueryClient();
  const list = useServerFn(listPackagePurchases);
  const { data, isPending, isError } = useQuery({ queryKey: ["package-purchases"], queryFn: () => list() });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["package-purchases"] }); onChange(); };
  return (
    <section className="mt-5 rounded-2xl border border-border p-4">
      <h3 className="text-sm font-semibold">Package purchases</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        A purchase appears here once its payment is confirmed. Each one creates its own office and draft campaign; homeowner lists are still uploaded here by Admin.
      </p>
      {data && data.launchDateTerms.length > 0 && (
        <p className="mt-3 rounded-xl bg-muted p-3 text-xs">
          Needs a decision: {data.launchDateTerms.map((c) => `${c.name} (term from launch ${formatDay(c.launchDate, "en")})`).join("; ")}. These earlier campaigns still count 12 months from the launch date, not from a purchase. Nothing was changed.
        </p>
      )}
      {isPending ? <p className="mt-3 text-sm text-muted-foreground">Loading…</p>
        : isError ? <p className="mt-3 text-sm text-destructive">Purchases could not be loaded.</p>
        : !data.orders.length ? <p className="mt-3 text-sm text-muted-foreground">No purchases yet.</p>
        : <ul className="mt-3 space-y-3">{data.orders.map((o) => <PurchaseRow key={o.id} o={o} offices={data.offices} onChange={refresh} />)}</ul>}
    </section>
  );
}
