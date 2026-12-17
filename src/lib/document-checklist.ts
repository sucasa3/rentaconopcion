/**
 * Document completion for the homeowner: one credit per category that has at
 * least one saved document, whatever the file count. Categories come only from
 * the type the homeowner chose at upload; nothing is read from file contents.
 */
export const DOCUMENT_CATEGORIES = ["inspection", "insurance", "mortgage", "tax", "records"] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

/** The upload type that fills each category. */
export const CATEGORY_UPLOAD_KIND = {
  inspection: "inspection",
  insurance: "insurance",
  mortgage: "mortgage_statement",
  tax: "property_tax",
  records: "service_record",
} as const satisfies Record<DocumentCategory, string>;

export interface DocumentChecklist {
  items: { category: DocumentCategory; done: boolean }[];
  completed: number;
  total: number;
  share: number;
}

export function documentChecklist(
  docs: readonly { kind: string }[],
  /** false only when records show no mortgage on the home; unknown counts as applicable */
  opts: { mortgageApplies?: boolean } = {},
): DocumentChecklist {
  const kinds = new Set(docs.map((doc) => doc.kind));
  const items = DOCUMENT_CATEGORIES
    // A mortgage statement already uploaded always counts, even if records show no loan.
    .filter((category) => category !== "mortgage" || opts.mortgageApplies !== false || kinds.has(CATEGORY_UPLOAD_KIND.mortgage))
    .map((category) => ({ category, done: kinds.has(CATEGORY_UPLOAD_KIND[category]) }));
  const completed = items.filter((item) => item.done).length;
  return { items, completed, total: items.length, share: completed / items.length };
}
