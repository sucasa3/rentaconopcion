type Book = { id: string; assigned_user_id?: string | null };

/** Never infer personal intake ownership from a team book's array position. */
export function personalBook<T extends Book>(books: T[], userId: string): T | null {
  return books.filter((b) => b.assigned_user_id === userId)
    .sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;
}

export async function assertPersonalBook(db: any, userId: string, portfolioId: string) {
  const { data: book, error } = await db.from("lender_portfolios")
    .select("id, lender_org_id, assigned_user_id")
    .eq("id", portfolioId).maybeSingle();
  if (error || !book || book.assigned_user_id !== userId) {
    throw new Error("Add homeowners to your own book. Team assignment is a separate manager action.");
  }
  const { data: member } = await db.from("lender_members").select("user_id")
    .eq("lender_org_id", book.lender_org_id).eq("user_id", userId).maybeSingle();
  if (!member) throw new Error("Active workspace membership required");
  return book;
}

/**
 * The caller's own client book, resolved on the server from their session —
 * never from a route or client-supplied id. An account has at most one
 * assigned book (unique index), and it counts only while the caller is still
 * a member of that book's workspace. A member without one (for example an
 * owner whose workspace already had a shared book) gets one created in their
 * own workspace; existing books and assignments are never touched.
 */
export async function resolvePersonalBook(admin: any, userId: string, prefer?: "agent" | "lender") {
  const { data: m } = await admin.from("lender_members")
    .select("lender_org_id, created_at").eq("user_id", userId).order("created_at", { ascending: true });
  const orgIds = ((m ?? []) as { lender_org_id: string }[]).map((r) => r.lender_org_id);
  if (!orgIds.length) throw new Error("Set up your professional workspace first.");
  const own = async () => {
    const { data } = await admin.from("lender_portfolios")
      .select("id, lender_org_id, assigned_user_id").eq("assigned_user_id", userId);
    return ((data ?? []) as { id: string; lender_org_id: string; assigned_user_id: string }[])
      .filter((b) => orgIds.includes(b.lender_org_id)).sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;
  };
  const existing = await own();
  if (existing) return existing;
  let orgId = orgIds[0]!;
  if (prefer) {
    const { data: orgs } = await admin.from("lender_orgs").select("id, org_type").in("id", orgIds);
    const match = orgIds.find((id) => ((orgs ?? []) as { id: string; org_type: string }[]).some((o) => o.id === id && o.org_type === prefer));
    if (match) orgId = match;
  }
  const { data: prof } = await admin.from("profiles").select("full_name, email").eq("id", userId).maybeSingle();
  const label = (prof?.full_name || prof?.email || "My").toString().trim() || "My";
  // The unique index decides a race: a failed insert means a book now exists.
  await admin.from("lender_portfolios").insert({ lender_org_id: orgId, name: `${label} — clients`, assigned_user_id: userId });
  const created = await own();
  if (!created) throw new Error("Active workspace membership required");
  return created;
}
