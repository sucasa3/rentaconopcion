import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { importFirmUploadRows } from "@/lib/invitation-campaign.functions";
import { fileToCsv } from "@/lib/spreadsheet-import";
import {
  mapUploadRows, parseCsvTable, rowLanguage, runUploadBatches, suggestMapping, toBatches, uploadCounts,
  UPLOAD_MAX_ROWS, type UploadField, type UploadMapping, type UploadProgress,
} from "@/lib/invitation-upload";

const FIELD_LABEL: Record<UploadField, string> = {
  name: "Full name", first: "First name", last: "Last name", email: "Email", address: "Property address",
  city: "City", state: "State", zip: "ZIP", language: "Language (optional)",
};
const FIELDS = Object.keys(FIELD_LABEL) as UploadField[];
const COUNT_LABEL: [string, string][] = [
  ["eligible", "Reserved"], ["duplicate", "Duplicate"], ["review", "Needs review"], ["suppressed", "Opted out"],
  ["waiting_capacity", "Waiting for capacity"], ["linked", "Also on another list"], ["invalid", "Incomplete"], ["unknown", "Not confirmed"],
];
const PREVIEW_ROWS = 8;
const RESULT_ROWS = 200;
const input = "w-full rounded-xl border border-border bg-background px-3 py-2 text-base sm:text-sm";
const btn = "rounded-full border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-50";

type Props = {
  campaignId: string; campaignName: string; language: "en" | "es" | "recipient";
  statusLabel: Record<string, string>; reasonLabel: Record<string, string>; onImported: () => void;
};
type Loaded = { fileName: string; headers: string[]; rows: string[][] };

export function InvitationListUpload({ campaignId, campaignName, language, statusLabel, reasonLabel, onImported }: Props) {
  const send = useServerFn(importFirmUploadRows);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Loaded | null>(null);
  const [mapping, setMapping] = useState<UploadMapping | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [running, setRunning] = useState(false);

  const mapped = file && mapping ? mapUploadRows(file.rows, mapping) : [];
  const batches = toBatches(mapped);
  const started = progress !== null;
  const finished = started && !running && !progress.error && progress.done.length === batches.length;
  const results = progress?.done.flat() ?? [];
  const counts = uploadCounts(results);
  const ready = !!mapping && mapping.email >= 0 && mapping.address >= 0 && mapped.length > 0;
  const defaultLanguage = language === "es" ? "Spanish" : "English";

  const reset = () => { setFile(null); setMapping(null); setProgress(null); setError(null); if (fileRef.current) fileRef.current.value = ""; };

  const onFile = async (f: File | undefined) => {
    reset();
    if (!f) return;
    try {
      const table = parseCsvTable(await fileToCsv(f));
      if (!table.rows.length) throw new Error("That file has a header row but no homeowners.");
      if (table.rows.length > UPLOAD_MAX_ROWS) throw new Error(`Upload up to ${UPLOAD_MAX_ROWS.toLocaleString()} rows per file.`);
      setFile({ fileName: f.name, ...table });
      setMapping(suggestMapping(table.headers));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That file could not be read.");
    }
  };

  // Always the campaign this card belongs to — for the first run and every retry.
  const run = async () => {
    setRunning(true);
    const p = await runUploadBatches(
      batches, async (rows) => (await send({ data: { id: campaignId, rows } })).results,
      progress ?? undefined, setProgress,
    );
    setProgress(p);
    setRunning(false);
    onImported();
  };

  const rowsDone = results.length;
  const describe = (r: (typeof results)[number]) => {
    const saved = statusLabel[r.status] ?? (r.status === "unknown" ? "Not confirmed" : r.status);
    if (r.already) return `Duplicate — already on this campaign's list (${saved.toLowerCase()})`;
    return r.reason && r.status !== "linked" && r.status !== "duplicate" ? `${saved} — ${reasonLabel[r.reason] ?? r.reason}` : saved;
  };

  return (
    <div className="mt-4 rounded-2xl border border-border p-3" data-testid="invitation-upload">
      <label className="text-xs font-medium" htmlFor={`file-${campaignId}`}>Upload homeowner list</label>
      <p className="mt-0.5 text-xs text-muted-foreground">
        CSV or Excel file for “{campaignName}”. You'll check the columns and a preview first; nothing is saved until you confirm, and no messages are sent.
      </p>
      <input
        ref={fileRef} id={`file-${campaignId}`} type="file" accept=".csv,.xlsx,.xls,text/csv" disabled={running}
        className="mt-2 block w-full text-xs file:mr-3 file:rounded-full file:border file:border-border file:bg-background file:px-3 file:py-1.5 file:text-xs file:font-semibold"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      {error && <p className="mt-2 text-xs text-destructive" role="alert">{error}</p>}

      {file && mapping && (
        <>
          <p className="mt-3 text-xs font-medium">{file.fileName}: {file.rows.length.toLocaleString()} rows. Check which column holds each detail.</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FIELDS.map((f) => (
              <label key={f} className="min-w-0 text-[11px] text-muted-foreground">
                {FIELD_LABEL[f]}
                <select
                  className={`${input} mt-0.5`} value={mapping[f]} disabled={started}
                  onChange={(e) => setMapping({ ...mapping, [f]: Number(e.target.value) })}
                >
                  <option value={-1}>{f === "language" ? `Not in file — use ${language === "recipient" ? "English" : defaultLanguage}` : "Not in file"}</option>
                  {file.headers.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                </select>
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Use either Full name or First and Last name. A blank language uses the campaign's language ({defaultLanguage}); it is never guessed from a name.
          </p>
          {!ready && <p className="mt-2 text-xs text-destructive">Choose the Email and Property address columns to continue.</p>}

          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-xs" aria-label="Preview of mapped rows">
              <thead className="text-left uppercase tracking-wider text-muted-foreground">
                <tr>{["Name", "Email", "Address", "City", "State", "ZIP", "Language"].map((h) => <th key={h} className="px-2 py-1.5 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {mapped.slice(0, PREVIEW_ROWS).map((r, i) => (
                  <tr key={i} className="border-t border-border">
                    {[r.name, r.email, r.address, r.city, r.state, r.zip].map((v, j) => <td key={j} className="px-2 py-1.5">{v || "—"}</td>)}
                    <td className="px-2 py-1.5">{rowLanguage(r.language, language) === "es" ? "Spanish" : "English"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Preview only — nothing saved yet.{mapped.length > PREVIEW_ROWS && ` Showing the first ${PREVIEW_ROWS} of ${mapped.length.toLocaleString()} rows.`}
          </p>

          {!started && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={btn} disabled={!ready} onClick={() => void run()}>Import {mapped.length.toLocaleString()} rows (no messages sent)</button>
              <button className={btn} onClick={reset}>Cancel</button>
            </div>
          )}
        </>
      )}

      {started && (
        <div className="mt-3" role="status">
          <progress className="h-2 w-full" max={mapped.length} value={rowsDone} aria-label="Import progress" />
          <p className="mt-1 text-xs text-muted-foreground">
            {rowsDone.toLocaleString()} of {mapped.length.toLocaleString()} rows checked · batch {Math.min(progress.done.length + (finished ? 0 : 1), batches.length)} of {batches.length}
            {running ? " · working…" : finished ? " · done" : ""}
          </p>
          {progress.error && !running && (
            <div className="mt-2 rounded-xl border border-destructive/40 p-2">
              <p className="text-xs text-destructive" role="alert">
                Batch {progress.done.length + 1} did not finish: {progress.error} Earlier batches are saved. Retrying is safe — rows that were already saved are not reserved twice.
              </p>
              <button className={`${btn} mt-2`} onClick={() => void run()}>Retry from batch {progress.done.length + 1}</button>
            </div>
          )}
          {rowsDone > 0 && (
            <>
              <p className="mt-2 text-xs font-medium">
                This upload: {COUNT_LABEL.filter(([k]) => k === "eligible" || k === "duplicate" || k === "review" || k === "suppressed" || k === "waiting_capacity" || counts[k])
                  .map(([k, label]) => `${counts[k] ?? 0} ${label.toLowerCase()}`).join(" · ")}
              </p>
              <div className="mt-2 max-h-64 overflow-auto">
                <table className="w-full text-xs" aria-label="Result for each row">
                  <thead className="text-left uppercase tracking-wider text-muted-foreground">
                    <tr><th className="px-2 py-1.5 font-medium">Row</th><th className="px-2 py-1.5 font-medium">Homeowner</th><th className="px-2 py-1.5 font-medium">Result</th></tr>
                  </thead>
                  <tbody>
                    {results.slice(0, RESULT_ROWS).map((r, i) => (
                      <tr key={i} className="border-t border-border">
                        <td className="px-2 py-1.5 tabular-nums">{i + 2}</td>
                        <td className="px-2 py-1.5">{mapped[i]?.name || mapped[i]?.email || "—"}</td>
                        <td className="px-2 py-1.5 text-muted-foreground">{describe(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {results.length > RESULT_ROWS && <p className="mt-1 text-xs text-muted-foreground">Showing the first {RESULT_ROWS} rows; the counts above cover all {results.length.toLocaleString()}.</p>}
            </>
          )}
          {finished && <button className={`${btn} mt-2`} onClick={reset}>Upload another list</button>}
        </div>
      )}
    </div>
  );
}
