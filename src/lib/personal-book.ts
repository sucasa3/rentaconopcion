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
 * The caller's own client book in one workspace, resolved on the server from
 * their session — never from a route book id. The organization is the one the
 * caller is a member of: `orgId` when given (rejected unless they belong to
 * it), otherwise their workspace of the requested type. Each member has at
 * most one assigned book per organization (unique index), so a book in another
 * workspace is never used. A member without one (for example an owner whose
 * workspace already had a shared book) gets one created in that organization;
 * existing books and assignments are never touched.
 */
export async function resolvePersonalBook(admin: any, userId: string, scope: { orgId?: string | undefined; workspace?: "agent" | "lender" | undefined } = {}) {
  const { data: m } = await admin.from("lender_members")
    .select("lender_org_id, created_at").eq("user_id", userId).order("created_at", { ascending: true });
  const orgIds = ((m ?? []) as { lender_org_id: string }[]).map((r) => r.lender_org_id);
  if (!orgIds.length) throw new Error("Set up your professional workspace first.");
  let orgId: string | undefined;
  if (scope.orgId) {
    if (!orgIds.includes(scope.orgId)) throw new Error("Active workspace membership required");
    orgId = scope.orgId;
  }
  if (scope.workspace) {
    const { data: orgs } = await admin.from("lender_orgs").select("id, org_type").in("id", orgIds);
    const ofType = new Set(((orgs ?? []) as { id: string; org_type: string }[]).filter((o) => o.org_type === scope.workspace).map((o) => o.id));
    // An agent gift never lands in a lender workspace, or the reverse.
    if (orgId && !ofType.has(orgId)) throw new Error("Active workspace membership required");
    orgId ??= orgIds.find((id) => ofType.has(id));
    if (!orgId) throw new Error("Set up your professional workspace first.");
  }
  orgId ??= orgIds[0]!;
  const own = async () => {
    const { data } = await admin.from("lender_portfolios")
      .select("id, lender_org_id, assigned_user_id").eq("lender_org_id", orgId).eq("assigned_user_id", userId);
    return ((data ?? []) as { id: string; lender_org_id: string; assigned_user_id: string }[])
      .sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;
  };
  const existing = await own();
  if (existing) return existing;
  const { data: prof } = await admin.from("profiles").select("full_name, email").eq("id", userId).maybeSingle();
  const label = (prof?.full_name || prof?.email || "My").toString().trim() || "My";
  // The unique index decides a race: a failed insert means a book now exists.
  await admin.from("lender_portfolios").insert({ lender_org_id: orgId, name: `${label} — clients`, assigned_user_id: userId });
  const created = await own();
  if (!created) throw new Error("Active workspace membership required");
  return created;
}
