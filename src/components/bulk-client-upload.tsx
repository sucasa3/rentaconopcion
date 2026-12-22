import { useRef, useState, type ReactNode } from "react";
import { Upload, Download, Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { fileToGrid, templateWorkbook } from "@/lib/spreadsheet-import";
import { useT, useLanguage } from "@/lib/i18n";
import {
  IMPORT_FIELDS, TEMPLATE_EXAMPLE, TEMPLATE_HEADERS, applyPreflight, applyRun, buildRecords, classifyLocal, countByStatus,
  exceptionsCsv, findHeaderRow, isSaved, runImportBatches, suggestClientMapping, toCsvBatches,
  type BatchRun, type ColumnFlag, type ImportField, type ImportMapping, type ImportRecord,
} from "@/lib/client-import";
import { previewClientImport } from "@/lib/client-import.functions";
import { ingestAgentPortfolioCsv } from "@/lib/agent.functions";
import { ingestPortfolioCsv } from "@/lib/lender.functions";

type Props = {
  /** Screens that save one prepared list in a single request (Discovery, test lab). */
  onCsv?: (csv: string) => void;
  /** Client books: the list is checked first, then saved in small batches. */
  importTo?: { portfolioId: string; workspace: "agent" | "lender" };
  onStart?: () => void;
  onImported?: (r: { added: number; batchIds: string[] }) => void;
  /** Shown after an import as "View my clients". */
  onDone?: () => void;
  busy?: boolean;
  title?: string;
  hint?: string;
  /** Screens with a fixed allowance (Discovery): said plainly before anything is sent. */
  limit?: number;
  /** When set, detailed column requirements sit in a disclosure beside the template. */
  columnsLabel?: string;
  footer?: ReactNode;
};

type BatchResult = { added: number; outcomes: string[] | null; batchId: string | null };
type Stage = "idle" | "mapping" | "checking" | "summary" | "importing" | "done";
const PREVIEW_CHUNK = 2000;
const SINGLE_REQUEST_LIMIT = 1_900_000;

const FIELD_LABELS: Record<ImportField, [string, string]> = {
  name: ["Full name", "Nombre completo"], first: ["First name", "Nombre"], last: ["Last name", "Apellido"],
  address: ["Property address", "Dirección de la propiedad"], city: ["City", "Ciudad"], state: ["State", "Estado"], zip: ["ZIP code", "Código postal"],
  email: ["Email", "Correo"], phone: ["Phone", "Teléfono"],
  loan: ["Original loan amount", "Monto original del préstamo"], rate: ["Interest rate", "Tasa de interés"], note: ["Note", "Nota"],
};

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

export function BulkClientUpload({ onCsv, importTo, onStart, onImported, onDone, busy, title, hint, limit, columnsLabel, footer }: Props) {
  const t = useT();
  const { language } = useLanguage();
  const es = language === "es";
  const L = (en: string, sp: string) => (es ? sp : en);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewFn = useServerFn(previewClientImport);
  const agentFn = useServerFn(ingestAgentPortfolioCsv);
  const lenderFn = useServerFn(ingestPortfolioCsv);

  const [stage, setStage] = useState<Stage>("idle");
  const [reading, setReading] = useState(false);
  const [fileName, setFileName] = useState("");
  const [grid, setGrid] = useState<string[][]>([]);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [flags, setFlags] = useState<Record<number, ColumnFlag>>({});
  const [records, setRecords] = useState<ImportRecord[]>([]);
  const [check, setCheck] = useState<{ capacityRemaining: number | null; keepsContacts: boolean } | null>(null);
  const [checked, setChecked] = useState(0);
  const [run, setRun] = useState<BatchRun<BatchResult>>({ done: [], pending: [], error: null });
  const [problem, setProblem] = useState<string | null>(null);

  const headers = grid[headerRow] ?? [];
  const sample = (i: number) => grid.slice(headerRow + 1, headerRow + 40).map((r) => r[i] ?? "").find((v) => v !== "") ?? "";
  const workspace = importTo?.workspace ?? "agent";

  /** Server and network messages in plain words; never a raw technical dump. */
  const friendly = (e: unknown) => {
    const m = e instanceof Error ? e.message : String(e ?? "");
    if (!m || /^\s*[[{]/.test(m) || /too_big|zod|invalid_type|unexpected token/i.test(m))
      return L("We couldn't process this part of the list. Nothing was lost — please try again.", "No pudimos procesar esta parte de la lista. No se perdió nada — inténtalo de nuevo.");
    if (/fetch|network|timeout|timed out|502|503|504/i.test(m))
      return L("The connection dropped. Records already saved are safe — press Retry to continue where it stopped.", "Se interrumpió la conexión. Los registros ya guardados están a salvo — presiona Reintentar para continuar donde se detuvo.");
    return m;
  };

  function reset() {
    setStage("idle"); setGrid([]); setMapping(null); setRecords([]); setCheck(null); setProblem(null);
    setRun({ done: [], pending: [], error: null });
    if (fileRef.current) fileRef.current.value = "";
  }

  async function handleFile(f: File) {
    setReading(true); setProblem(null);
    try {
      const g = await fileToGrid(f);
      const h = findHeaderRow(g);
      const s = suggestClientMapping(g[h] ?? []);
      setGrid(g); setHeaderRow(h); setMapping(s.mapping); setFlags(s.flags); setFileName(f.name); setStage("mapping");
    } catch (err) {
      toast.error(err instanceof Error && !/^\s*[[{]/.test(err.message) ? err.message : t("biz.upload.read_error"));
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const hasName = !!mapping && (mapping.name >= 0 || mapping.first >= 0 || mapping.last >= 0);
  const hasReach = !!mapping && (mapping.address >= 0 || mapping.email >= 0 || mapping.phone >= 0);

  async function review() {
    if (!mapping) return;
    setProblem(null);
    let recs = classifyLocal(buildRecords(grid, headerRow, mapping), workspace);
    if (!importTo) { setRecords(recs); setStage("summary"); return; }
    setStage("checking"); setChecked(0);
    try {
      const ready = recs.filter((r) => r.status === "ready" || r.status === "contact_only");
      const existing: number[] = [], suppressed: number[] = [];
      let capacityRemaining: number | null = null, keepsContacts = false;
      for (let i = 0; i === 0 || i < ready.length; i += PREVIEW_CHUNK) {
        // eslint-disable-next-line no-await-in-loop
        const r = await previewFn({ data: { ...importTo, rows: ready.slice(i, i + PREVIEW_CHUNK).map(({ row, address, city, state, zip, email, phone }) => ({ row, address, city, state, zip, email, phone })) } });
        existing.push(...r.existing); suppressed.push(...r.suppressed);
        capacityRemaining = r.capacityRemaining; keepsContacts = r.keepsContacts;
        setChecked(Math.min(ready.length, i + PREVIEW_CHUNK));
      }
      recs = applyPreflight(recs, { existing, suppressed, capacityRemaining });
      setRecords(recs); setCheck({ capacityRemaining, keepsContacts }); setStage("summary");
    } catch (e) { setProblem(friendly(e)); setStage("mapping"); }
  }

  const sendable = (r: ImportRecord) =>
    r.status === "ready" || r.status === "contact_only" || (r.status === "held" && (workspace === "lender" || !!check?.keepsContacts));

  async function send(batch: { csv: string }): Promise<BatchResult> {
    const data = { portfolioId: importTo!.portfolioId, csv: batch.csv, batched: true };
    const r: any = workspace === "agent" ? await agentFn({ data }) : await lenderFn({ data });
    return { added: r.inserted ?? 0, outcomes: Array.isArray(r.outcomes) ? r.outcomes : null, batchId: r.mixed?.batchId ?? r.batchId ?? null };
  }

  async function runImport(from?: BatchRun<BatchResult>) {
    setProblem(null);
    if (!importTo) {
      const csv = toCsvBatches(records.filter(sendable), Infinity, Infinity)[0]?.csv ?? "";
      if (!csv) return setProblem(L("There is nothing to import in this list.", "No hay nada que importar en esta lista."));
      if (csv.length > SINGLE_REQUEST_LIMIT) return setProblem(L("This list is too large for this screen. Split it into smaller files and upload them one at a time.", "Esta lista es demasiado grande para esta pantalla. Divídela en archivos más pequeños y súbelos uno a la vez."));
      onCsv?.(csv); reset(); return;
    }
    const start = from ?? { done: [], pending: toCsvBatches(records.filter(sendable)), error: null };
    if (!from) onStart?.();
    setStage("importing"); setRun(start);
    const result = await runImportBatches(start, send, setRun);
    setRun(result);
    if (result.error) return;
    setRecords((rs) => applyRun(rs, result, (r) => r.added, (r) => r.outcomes));
    setStage("done");
    onImported?.({ added: result.done.reduce((s, d) => s + d.result.added, 0), batchIds: result.done.flatMap((d) => (d.result.batchId ? [d.result.batchId] : [])) });
  }

  const pending = reading || busy;
  const counts = countByStatus(records);
  const fmt = (n: number) => n.toLocaleString(es ? "es-US" : "en-US");
  const willSend = records.filter(sendable).length;
  const sentRows = run.done.reduce((s, d) => s + d.batch.rows.length, 0);
  const totalRows = sentRows + run.pending.reduce((s, b) => s + b.rows.length, 0);
  const addedSoFar = run.done.reduce((s, d) => s + d.result.added, 0);
  const pendingSave = stage !== "done";
  const exceptions = records.filter((r) => !isSaved(r.status) && r.status !== "ready" && !(pendingSave && sendable(r))).length;
  const withAddress = records.filter((r) => r.address && (r.status === "ready" || r.status === "existing" || r.status === "held" || r.status === "suppressed")).length;
  const overLimit = !importTo && limit != null && records.filter((r) => r.status === "ready").length > limit;
  const flagged = Object.entries(flags).filter(([i]) => !mapping || !Object.values(mapping).includes(Number(i)));
  const btn = "inline-flex items-center gap-1.5 rounded-full border border-border px-5 py-2.5 text-sm font-medium hover:bg-secondary disabled:opacity-60";
  const primary = "inline-flex items-center gap-1.5 rounded-full gradient-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60";
  const Row = ({ label, value, note }: { label: string; value: string; note?: string }) => (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border py-2 text-sm last:border-0">
      <div className="min-w-0"><div>{label}</div>{note && <div className="text-xs text-muted-foreground">{note}</div>}</div>
      <div className="font-semibold tabular-nums">{value}</div>
    </div>
  );

  return (
    <div className="rounded-3xl border border-border bg-card p-4 shadow-soft sm:p-6" data-testid="bulk-client-upload">
      <div className="flex items-center gap-2">
        <Upload className="h-4 w-4 text-primary" />
        <h2 className="text-base font-semibold">{title ?? t("biz.upload.title")}</h2>
      </div>

      {stage === "idle" && (
        <>
          <p className="mt-1 break-words text-xs text-muted-foreground">
            {hint ?? L("Upload the list exactly as your CRM exports it (CSV or Excel). SuCasa finds the columns it needs, shows you a summary, and nothing is saved until you confirm.", "Sube la lista tal como la exporta tu CRM (CSV o Excel). SuCasa encuentra las columnas que necesita, te muestra un resumen y no guarda nada hasta que confirmes.")}
          </p>
          <input
            ref={fileRef} type="file" className="hidden"
            accept=".csv,text/csv,.xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); }}
          />
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => fileRef.current?.click()} disabled={pending} className={btn}>
              {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              {pending ? t("biz.upload.importing") : t("biz.upload.choose")}
            </button>
            <button onClick={() => download("sucasa-homeowners-template.csv", "\uFEFF" + [TEMPLATE_HEADERS, TEMPLATE_EXAMPLE].map((r) => r.join(",")).join("\r\n") + "\r\n", "text/csv")} className={btn}>
              <Download className="h-3.5 w-3.5" /> {L("CSV template", "Plantilla CSV")}
            </button>
            <button onClick={() => void templateWorkbook().then((b) => download("sucasa-homeowners-template.xlsx", b, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).catch(() => toast.error(L("The template could not be created. Please try again.", "No se pudo crear la plantilla. Inténtalo de nuevo.")))} className={btn}>
              <Download className="h-3.5 w-3.5" /> {L("Excel template", "Plantilla Excel")}
            </button>
          </div>
          {limit != null && <p className="mt-3 break-words text-xs font-medium" data-testid="upload-limit">{L(`This step covers up to ${limit} homes. If your list has more, only ${limit} are used and the rest are listed as not included — nothing else is charged or sent.`, `Este paso cubre hasta ${limit} casas. Si tu lista tiene más, solo se usan ${limit} y el resto aparece como no incluido — no se cobra ni se envía nada más.`)}</p>}
          {columnsLabel && (
            <details className="mt-3 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground">{columnsLabel}</summary>
              <p className="mt-1 break-words">{L("Each row needs a name, plus a property address, a phone or an email. A row with an address becomes a Home Profile; a row with only a phone or email is saved as a contact and uses no capacity. Original loan amount, rate and a note are optional. The example row in the template is never imported.", "Cada fila necesita un nombre, más la dirección de la propiedad, un teléfono o un correo. Una fila con dirección se convierte en un Perfil del Hogar; una fila con solo teléfono o correo se guarda como contacto y no usa capacidad. Monto original del préstamo, tasa y nota son opcionales. La fila de ejemplo de la plantilla nunca se importa.")}</p>
            </details>
          )}
        </>
      )}

      {stage === "mapping" && mapping && (
        <div className="mt-3">
          <p className="text-sm font-medium">{L("Step 1 of 2 — Check the columns", "Paso 1 de 2 — Revisa las columnas")}</p>
          <p className="mt-1 break-words text-xs text-muted-foreground">
            {fileName} · {fmt(Math.max(0, grid.length - headerRow - 1))} {L("rows", "filas")} · {fmt(headers.length)} {L("columns", "columnas")}. {L("Only the columns you choose here are uploaded; the rest stay on your device and your file is not changed.", "Solo se suben las columnas que elijas aquí; el resto se queda en tu dispositivo y tu archivo no se modifica.")}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {IMPORT_FIELDS.map((f) => (
              <label key={f} className="block min-w-0 text-xs text-muted-foreground">
                {FIELD_LABELS[f][es ? 1 : 0]}
                <select
                  aria-label={FIELD_LABELS[f][es ? 1 : 0]}
                  value={mapping[f]}
                  onChange={(e) => setMapping({ ...mapping, [f]: Number(e.target.value) })}
                  className="mt-1 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  <option value={-1}>{L("Not in this file", "No está en este archivo")}</option>
                  {headers.map((h, i) => h !== "" && (
                    <option key={i} value={i}>{h}{sample(i) ? ` — ${sample(i).slice(0, 28)}` : ""}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {flagged.length > 0 && (
            <div className="mt-3 rounded-xl border border-border bg-secondary p-3 text-xs">
              <div className="flex items-center gap-1.5 font-medium"><AlertTriangle className="h-3.5 w-3.5" /> {L("Columns we did not choose for you", "Columnas que no elegimos por ti")}</div>
              <ul className="mt-1 space-y-1 text-muted-foreground">
                {flagged.map(([i, kind]) => (
                  <li key={i} className="break-words">
                    <span className="font-medium text-foreground">{headers[Number(i)]}</span>{" — "}
                    {kind === "mailing" ? L("looks like a mailing address. It is used only if you select it as the property address.", "parece una dirección postal. Solo se usa si la eliges como dirección de la propiedad.")
                      : kind === "balance" ? L("looks like a current balance. SuCasa never records a balance as the original loan amount, so it is not imported.", "parece un saldo actual. SuCasa nunca registra un saldo como monto original del préstamo, así que no se importa.")
                      : L("is a money column we can't identify. Select it as the original loan amount only if that is what it is.", "es una columna de dinero que no podemos identificar. Elígela como monto original del préstamo solo si eso es lo que contiene.")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(!hasName || !hasReach) && <p className="mt-3 text-xs text-destructive">{!hasName ? L("Choose the column that holds the name.", "Elige la columna que contiene el nombre.") : L("Choose a property address, email or phone column.", "Elige una columna de dirección de la propiedad, correo o teléfono.")}</p>}
          {problem && <p role="alert" className="mt-3 text-sm text-destructive">{problem}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => void review()} disabled={!hasName || !hasReach} className={primary}>{L("Review summary", "Ver resumen")}</button>
            <button onClick={reset} className={btn}>{L("Cancel", "Cancelar")}</button>
          </div>
        </div>
      )}

      {stage === "checking" && (
        <p className="mt-4 flex items-center gap-2 text-sm" role="status"><Loader2 className="h-4 w-4 animate-spin" /> {L("Checking your list against your client book…", "Comparando tu lista con tu cartera…")} {fmt(checked)}</p>
      )}

      {stage === "summary" && (
        <div className="mt-3">
          <p className="text-sm font-medium">{L("Step 2 of 2 — Confirm before anything is saved", "Paso 2 de 2 — Confirma antes de guardar")}</p>
          <div className="mt-2">
            <Row label={L("Total records in the file", "Registros totales en el archivo")} value={fmt(records.length)} />
            <Row label={L("With a property address", "Con dirección de la propiedad")} value={fmt(withAddress)} />
            <Row label={L("Contact only (no address)", "Solo contacto (sin dirección)")} value={fmt(counts.contact_only)} note={L("Saved as contacts with their phone or email. They use no capacity and start no search.", "Se guardan como contactos con su teléfono o correo. No usan capacidad ni inician ninguna búsqueda.")} />
            <Row label={L("Duplicates inside this file", "Duplicados dentro de este archivo")} value={fmt(counts.duplicate_in_file)} />
            {importTo && <Row label={L("Already in your client book", "Ya están en tu cartera")} value={fmt(counts.existing)} note={L("Left exactly as they are — never overwritten.", "Se dejan tal como están — nunca se sobrescriben.")} />}
            <Row label={L("Incomplete", "Incompletos")} value={fmt(counts.incomplete)} />
            {importTo && <Row label={L("Opted out or removed", "Pidieron no ser contactados")} value={fmt(counts.suppressed)} />}
            {counts.example > 0 && <Row label={L("Template example rows ignored", "Filas de ejemplo ignoradas")} value={fmt(counts.example)} />}
            {importTo && <Row label={L("Capacity left on your account", "Capacidad disponible en tu cuenta")} value={check?.capacityRemaining == null ? "—" : fmt(check.capacityRemaining)} />}
            {importTo && <Row label={L("Expected to be added now", "Se espera agregar ahora")} value={fmt(counts.ready)} note={L(`Uses ${fmt(counts.ready)} of your capacity.`, `Usa ${fmt(counts.ready)} de tu capacidad.`)} />}
            {importTo && counts.held > 0 && <Row label={L("Over your capacity", "Por encima de tu capacidad")} value={fmt(counts.held)} note={workspace === "lender" ? L("Kept waiting; they use no capacity until there is room.", "Quedan en espera; no usan capacidad hasta que haya espacio.") : L("Not added until you have more capacity.", "No se agregan hasta que tengas más capacidad.")} />}
          </div>
          {overLimit && <p role="alert" className="mt-3 break-words text-sm font-medium text-destructive">{L(`This list has ${fmt(counts.ready)} homes and this step covers up to ${limit}. Only ${limit} will be used; the others are reported as not included.`, `Esta lista tiene ${fmt(counts.ready)} casas y este paso cubre hasta ${limit}. Solo se usarán ${limit}; las demás se reportan como no incluidas.`)}</p>}
          <p className="mt-3 break-words text-xs text-muted-foreground">{L("Importing only adds these records to your own client book. It does not send invitations, emails or texts, and it does not start any paid property or owner search.", "Importar solo agrega estos registros a tu propia cartera. No envía invitaciones, correos ni mensajes de texto, y no inicia ninguna búsqueda pagada de propiedades o propietarios.")}</p>
          {problem && <p role="alert" className="mt-3 text-sm text-destructive">{problem}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={() => void runImport()} disabled={willSend === 0 || busy} className={primary}>{L(`Confirm and import ${fmt(willSend)}`, `Confirmar e importar ${fmt(willSend)}`)}</button>
            <button onClick={() => setStage("mapping")} className={btn}>{L("Back to columns", "Volver a columnas")}</button>
            <button onClick={reset} className={btn}>{L("Cancel", "Cancelar")}</button>
            {exceptions > 0 && <button onClick={() => download("sucasa-not-imported.csv", exceptionsCsv(records, es, sendable), "text/csv")} className={btn}><Download className="h-3.5 w-3.5" /> {L("Download rows not being imported", "Descargar filas que no se importan")}</button>}
          </div>
        </div>
      )}

      {stage === "importing" && (
        <div className="mt-4" role="status">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-center gap-2">{!run.error && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}{L("Importing", "Importando")} {fmt(sentRows)} / {fmt(totalRows)}</span>
            <span className="font-semibold tabular-nums">{totalRows ? Math.round((sentRows / totalRows) * 100) : 0}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full bg-primary transition-all" style={{ width: `${totalRows ? (sentRows / totalRows) * 100 : 0}%` }} /></div>
          {run.error ? (
            <div className="mt-3">
              <p role="alert" className="break-words text-sm text-destructive">{friendly(new Error(run.error))}</p>
              <p className="mt-1 text-xs text-muted-foreground">{L(`${fmt(sentRows)} records are saved. ${fmt(totalRows - sentRows)} are still waiting.`, `${fmt(sentRows)} registros están guardados. ${fmt(totalRows - sentRows)} siguen pendientes.`)}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={() => void runImport(run)} className={primary}>{L("Retry", "Reintentar")}</button>
                <button onClick={() => { setRecords((rs) => applyRun(rs, run, (r) => r.added, (r) => r.outcomes)); setStage("done"); onImported?.({ added: addedSoFar, batchIds: run.done.flatMap((d) => (d.result.batchId ? [d.result.batchId] : [])) }); }} className={btn}>{L("Stop here", "Detener aquí")}</button>
              </div>
            </div>
          ) : <p className="mt-2 text-xs text-muted-foreground">{L("Keep this page open until it finishes.", "Mantén esta página abierta hasta que termine.")}</p>}
        </div>
      )}

      {stage === "done" && (
        <div className="mt-3">
          <p className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="h-4 w-4 text-primary" /> {L("Import finished", "Importación terminada")}</p>
          <div className="mt-2">
            <Row label={L("Added with an address", "Agregados con dirección")} value={fmt(counts.added)} />
            <Row label={L("Saved as contacts (no address)", "Guardados como contactos (sin dirección)")} value={fmt(counts.contact_saved)} note={L("They use no capacity and start no search.", "No usan capacidad ni inician ninguna búsqueda.")} />
            <Row label={L("Updated", "Actualizados")} value="0" note={L("Existing records are never overwritten by an upload.", "Una carga nunca sobrescribe registros existentes.")} />
            <Row label={L("Already in your client book", "Ya estaban en tu cartera")} value={fmt(counts.existing)} />
            <Row label={L("Duplicates inside this file", "Duplicados dentro de este archivo")} value={fmt(counts.duplicate_in_file)} />
            <Row label={L("Opted out or removed", "Pidieron no ser contactados")} value={fmt(counts.suppressed)} />
            <Row label={L("Held for capacity", "En espera de capacidad")} value={fmt(counts.held)} />
            <Row label={L("Incomplete", "Incompletos")} value={fmt(counts.incomplete)} />
            {counts.example > 0 && <Row label={L("Template example rows ignored", "Filas de ejemplo ignoradas")} value={fmt(counts.example)} />}
            {counts.review > 0 && <Row label={L("Need your review", "Necesitan tu revisión")} value={fmt(counts.review)} />}
            <Row label={L("Not saved", "No guardados")} value={fmt(counts.failed + counts.rejected + counts.partial + counts.ready + counts.contact_only)} />
            <Row label={L("Total records in the file", "Registros totales en el archivo")} value={fmt(records.length)} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {onDone && <button onClick={onDone} className={primary}>{L("View my clients", "Ver mis clientes")}</button>}
            {exceptions > 0 && <button onClick={() => download("sucasa-import-exceptions.csv", exceptionsCsv(records, es), "text/csv")} className={btn}><Download className="h-3.5 w-3.5" /> {L(`Download ${fmt(exceptions)} exceptions`, `Descargar ${fmt(exceptions)} excepciones`)}</button>}
            <button onClick={reset} className={btn}>{L("Upload another list", "Subir otra lista")}</button>
          </div>
        </div>
      )}
      {footer}
    </div>
  );
}
