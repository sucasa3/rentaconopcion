import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { personalBook } from "./personal-book";
import { todayAnalysis } from "./discovery-status";
import { selectInChunks } from "./chunked-in";

/**
 * Business-side reads for the agent and lender command centers.
 *
 * One request fills the whole dashboard: headline counts, today's list, the
 * single opportunity set and campaign performance. No property-record lookups
 * happen here — the dashboard never triggers an external data pull.
 */

// The normal dashboard is always scoped to the caller's own memberships —
// including platform admins. Cross-organization views live on admin screens.
async function myOrgs(supabase: any, userId: string, orgType: "agent" | "lender") {
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  const { data: members } = await supabase
    .from("lender_members")
    .select("lender_org_id, role, lender_orgs(id, name, org_type, plan)")
    .eq("user_id", userId);
  const mine = (members ?? []).filter((m: any) => m.lender_orgs?.org_type === orgType);
  return {
    orgs: mine.map((m: any) => m.lender_orgs),
    isAdmin: Boolean(isAdmin),
    isManager: Boolean(isAdmin && mine.length) || mine.some((m: any) => ["owner", "admin", "manager"].includes(m.role)),
  };
}

export const getMyWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    const roleList = (roles ?? []).map((r: any) => r.role as string);

    const { data: members } = await supabase
      .from("lender_members")
      .select("role, lender_orgs(id, name, org_type)")
      .eq("user_id", userId);
    const orgTypes = (members ?? []).map((m: any) => m.lender_orgs?.org_type).filter(Boolean);

    const isAgent = orgTypes.includes("agent");
    const isLender = orgTypes.includes("lender") || roleList.includes("lender");
    const isAdmin = roleList.includes("admin");

    const home = isAgent ? "/agent" : isLender ? "/lender" : isAdmin ? "/admin" : "/dashboard";
    return { roles: roleList, isAgent, isLender, isAdmin, home };
  });

export const getBusinessOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ orgType: z.enum(["agent", "lender"]) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { orgs, isManager } = await myOrgs(supabase, userId, data.orgType);
    const orgIds = orgs.map((o: any) => o.id);

    const empty = {
      orgs: [] as any[],
      isManager,
      myUserId: userId,
      personalBookId: null as string | null,
      books: [] as any[],
      counts: { people: 0, contacts: 0, activated: 0, prospects: 0, opportunities: 0, campaigns: 0 },
      opportunities: [] as any[],
      today: [] as any[],
      campaigns: [] as any[],
      signalsError: null as string | null,
      enrichmentProcessing: 0,
      analysis: todayAnalysis([]),
    };
    if (!orgIds.length) {
      // A member paused by a seat reduction gets an explicit message, not "no access yet".
      let paused = false;
      if (data.orgType === "lender") {
        const { data: s } = await supabase
          .from("lender_suspended_members")
          .select("id")
          .eq("user_id", userId)
          .limit(1);
        paused = Boolean(s?.length);
      }
      return { ...empty, paused };
    }

    const { data: portfolios } = await supabase
      .from("lender_portfolios")
      .select("id, name, lender_org_id, assigned_user_id")
      .in("lender_org_id", orgIds);

    const teamOrgs = new Set<string>();
    if (data.orgType === "lender") {
      for (const oid of orgIds) {
        const { data: t } = await supabase.rpc("lender_team_enabled", { _org_id: oid });
        if (t) teamOrgs.add(oid);
      }
    }
    const visible = (portfolios ?? []).filter(
      (p: any) =>
        isManager ||
        p.assigned_user_id === userId ||
        (!p.assigned_user_id && !teamOrgs.has(p.lender_org_id)),
    );
    const owned = personalBook(visible, userId);
    visible.sort((a: any, b: any) => Number(b.id === owned?.id) - Number(a.id === owned?.id) || a.id.localeCompare(b.id));
    const bookIds = visible.map((p: any) => p.id);
    if (!bookIds.length) return { ...empty, orgs };

    const clientQuery = supabase
      .from("lender_portfolio_clients")
      .select("id, portfolio_id, client_name, client_email, client_phone, homeowner_id, created_at, updated_at")
      .in("portfolio_id", bookIds);
    if (data.orgType === "agent") clientQuery.is("archived_at", null);
    const { data: clients, error: clientError } = await clientQuery;
    if (clientError) throw new Error("Unable to load homeowners");
    const rows = clients ?? [];
    const clientById = new Map(rows.map((c: any) => [c.id, c]));
    // Unique people behind the property rows (one person can own several
    // homes): email first, then phone, then normalized name.
    const contactKeys = new Set(
      rows.map((c: any) => {
        const email = c.client_email?.trim().toLowerCase();
        if (email) return `e:${email}`;
        const phone = c.client_phone?.replace(/\D/g, "");
        if (phone && phone.length >= 7) return `p:${phone}`;
        return `n:${String(c.client_name ?? "").trim().toLowerCase().replace(/\s+/g, " ")}`;
      }),
    );

    // Signals: batched by scoped homeowner ids; a failed batch is reported
    // to the client (signalsError) instead of looking like "no signals yet".
    let opps: any[] = [];
    let signalsError: string | null = null;
    let analysis = todayAnalysis([]);
    try {
      const ids = rows.map((r: any) => r.id);
      opps = (
        await selectInChunks(ids, (b) =>
          supabase
            .from("homeowner_opportunities")
            .select("id, portfolio_client_id, category, strength, score, reasons, state, network, confidence, signal_key")
            .in("portfolio_client_id", b)
            .eq("state", "open")
            .order("score", { ascending: false })
            .limit(200),
        )
      )
        .sort((a: any, b: any) => (b.score ?? 0) - (a.score ?? 0))
        .slice(0, 200);
      const jobs = await selectInChunks(ids, (b) => {
        const query = supabase.from("property_enrichment_queue").select("status").in("portfolio_client_id", b);
        return data.orgType === "agent" ? query : query.eq("status", "processing");
      });
      analysis = todayAnalysis(jobs);
    } catch (e) {
      console.error("[business-overview] signal fetch failed", e);
      signalsError = "signals_unavailable";
    }

    let opportunities = (opps ?? []).map((o: any) => {
      const c: any = clientById.get(o.portfolio_client_id);
      return {
        id: o.id,
        category: o.category,
        strength: o.strength,
        score: o.score,
        reason: (o.reasons ?? [])[0] ?? null,
        detail: (o.reasons ?? [])[1] ?? null,
        network: o.network ?? null,
        confidence: o.confidence ?? null,
        signalKey: o.signal_key ?? null,
        clientId: o.portfolio_client_id,
        clientName: c?.client_name ?? "Homeowner",
        activated: Boolean(c?.homeowner_id),
        portfolioId: c?.portfolio_id ?? null,
      };
    });
    if (data.orgType === "lender") {
      const { readLenderWorkspace } = await import("./lender-workspace.server");
      const ws = await readLenderWorkspace(supabase, userId);
      opportunities = (ws?.book ?? []).filter(c => bookIds.includes(c.portfolioId)).flatMap(c =>
        c.reviews.map(r => ({ id:r.id, category:r.type, strength:"review", score:r.priority,
          reason:r.why[0] ?? null, detail:r.why[1] ?? null, network:null, confidence:null,
          signalKey:null, clientId:c.id, clientName:c.name, activated:Boolean(c.homeownerId), portfolioId:c.portfolioId })));
    }


    // Campaigns: what is switched on for these orgs, plus delivery counts.
    const { data: activations } = await supabase
      .from("campaign_activations")
      .select("id, campaign_id, active, lender_org_id, campaigns(id, name, key)")
      .in("lender_org_id", orgIds)
      .eq("active", true);

    const campaignIds = [...new Set((activations ?? []).map((a: any) => a.campaign_id))];
    const { data: sends } = campaignIds.length
      ? await supabase
          .from("campaign_sends")
          .select("campaign_id, status")
          .in("campaign_id", campaignIds)
          .in("lender_org_id", orgIds)
      : { data: [] as any[] };

    const campaigns = campaignIds.map((id) => {
      const a: any = (activations ?? []).find((x: any) => x.campaign_id === id);
      const mine = (sends ?? []).filter((s: any) => s.campaign_id === id);
      return {
        id,
        name: a?.campaigns?.name ?? "Campaign",
        key: a?.campaigns?.key ?? null,
        sent: mine.filter((s: any) => s.status === "sent").length,
        queued: mine.filter((s: any) => s.status !== "sent").length,
        people: mine.length,
      };
    });

    // Today: the few people who most deserve a touch right now.
    const recentlyActivated = rows
      .filter((c: any) => c.homeowner_id)
      .slice(0, 20)
      .map((c: any) => ({
        kind: "activated" as const,
        clientId: c.id,
        portfolioId: c.portfolio_id,
        name: c.client_name ?? "Homeowner",
        line: "Activated their Home Profile",
      }));

    const today = [
      ...opportunities.slice(0, 3).map((o) => ({
        kind: "opportunity" as const,
        clientId: o.clientId,
        portfolioId: o.portfolioId,
        name: o.clientName,
        line: o.reason ?? "New signal",
        category: o.category,
      })),
      ...recentlyActivated.slice(0, 2),
    ];

    return {
      orgs,
      isManager,
      myUserId: userId,
      personalBookId: owned?.id ?? null,
      books: visible.map((p: any) => ({
        id: p.id,
        name: p.name,
        orgId: p.lender_org_id,
        assigned_user_id: p.assigned_user_id,
        clientCount: rows.filter((c: any) => c.portfolio_id === p.id).length,
      })),
      counts: {
        people: rows.length,
        contacts: contactKeys.size,
        activated: rows.filter((c: any) => c.homeowner_id).length,
        prospects: rows.filter((c: any) => !c.homeowner_id).length,
        opportunities: opportunities.length,
        campaigns: campaigns.length,
      },
      opportunities: opportunities.slice(0, 24),
      today,
      campaigns,
      signalsError,
      enrichmentProcessing: analysis.running,
      analysis,
    };
  });
