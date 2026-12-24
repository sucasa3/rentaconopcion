/**
 * Inspection reports are saved with "immediate" / "12_months" / "1_3_years" / "monitor";
 * older rows and tests use "high" / "medium". One reading for the score, the Home Record
 * and the plan, so a documented concern is never dropped because of its wording.
 */
export function findingLevel(urgency: string | null | undefined): "high" | "medium" | null {
  const u = (urgency ?? "").toLowerCase();
  if (u === "immediate" || u === "high") return "high";
  if (u === "12_months" || u === "medium") return "medium";
  return null;
}
