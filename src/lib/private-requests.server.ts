import { requestInbox, sameRecipient, type Destination, type RequestRoute, type Topic, type TopicRequest } from "./private-requests";

const requests = "homeowner_topic_requests";
const routes = "homeowner_request_routes";

function read<T>(result: { data: T[] | null; error: { code?: string } | null }): T[] {
  if (result.error) {
    // Deployments pending the migration have no recipients or active requests.
    if (["PGRST205", "42P01"].includes(result.error.code ?? "")) return [];
    throw new Error("Requests unavailable");
  }
  return result.data ?? [];
}

export async function myRequestOptions(admin: any, user: string) {
  const [links, open] = await Promise.all([
    admin.from(routes).select("*").eq("homeowner_id", user),
    admin.from(requests).select("*").eq("homeowner_id", user).is("withdrawn_at", null),
  ]);
  const choices = read<RequestRoute>(links).filter(r => r.homeowner_id === user);
  return {
    choices: choices.map(({ source_kind, source_id, recipient_id, org_id, professional, company }) =>
      ({ source_kind, source_id, recipient_id, org_id, professional, company })),
    open: read<TopicRequest>(open).filter(r => r.homeowner_id === user).map(r => ({
      id: r.id, topic: r.topic, professional: choices.find(c => sameRecipient(c, r))?.professional ?? null,
    })),
  };
}

export async function sendTopic(admin: any, user: string, input: Destination & { topic: Topic; consent: true }) {
  if (input.consent !== true) throw new Error("Permission required");
  const result = await admin.from(routes).select("*").eq("homeowner_id", user)
    .eq("source_kind", input.source_kind).eq("source_id", input.source_id)
    .eq("org_id", input.org_id).eq("recipient_id", input.recipient_id);
  const matches = read<RequestRoute>(result);
  const route = matches[0];
  if (matches.length !== 1 || !route || route.homeowner_id !== user || !sameRecipient(route, input))
    throw new Error("Recipient unavailable");
  const { error } = await admin.from(requests).insert({
    homeowner_id: user, source_kind: route.source_kind, source_id: route.source_id,
    recipient_id: route.recipient_id, org_id: route.org_id, topic: input.topic, disclosure_version: "topic-v1",
  });
  if (error && error.code !== "23505") throw new Error("Request could not be saved");
  return { ok: true };
}

export async function withdrawTopic(admin: any, user: string, id: string) {
  const { error } = await admin.from(requests).update({ withdrawn_at: new Date().toISOString() })
    .eq("id", id).eq("homeowner_id", user).is("withdrawn_at", null);
  if (error) throw new Error("Could not withdraw request");
  return { ok: true };
}

export async function myInbox(admin: any, user: string, workspace: "agent" | "lender", orgId?: string) {
  let query = admin.from(requests).select("*").eq("recipient_id", user).is("withdrawn_at", null);
  if (orgId) query = query.eq("org_id", orgId);
  const pending = read<TopicRequest>(await query.order("created_at", { ascending: false }));
  if (!pending.length) return [];
  const links: RequestRoute[] = [];
  for (let i = 0; i < pending.length; i += 100) {
    const result = await admin.from(routes).select("*").eq("recipient_id", user).eq("org_type", workspace)
      .in("source_id", pending.slice(i, i + 100).map(r => r.source_id));
    links.push(...read<RequestRoute>(result));
  }
  return requestInbox(links, pending, user, workspace, orgId);
}
