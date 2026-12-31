// The queue has already applied access, deduplication, outcome and ranking rules.
export function summarizeRankedBook(rows: readonly { categoryLabel: string }[], limited: boolean) {
  const counts = new Map<string, number>();
  for (const { categoryLabel } of rows)
    counts.set(categoryLabel, (counts.get(categoryLabel) ?? 0) + 1);
  return {
    total: rows.length,
    limited,
    groups: Array.from(counts, ([label, count]) => ({ label, count })).sort(
      (a, b) => b.count - a.count,
    ),
  };
}
