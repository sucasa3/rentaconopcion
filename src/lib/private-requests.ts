export const topics = ["selling", "buying", "value", "refinance", "equity", "contractor"] as const;
export type Topic = typeof topics[number];
export const topicNames: Record<Topic, [string, string]> = {
  selling: ["Selling a home", "Vender una vivienda"],
  buying: ["Buying a home", "Comprar una vivienda"],
  value: ["Home valuation", "Valoración de la vivienda"],
  refinance: ["Refinancing", "Refinanciamiento"],
  equity: ["Using home equity", "Usar el capital de la vivienda"],
  contractor: ["Contractor recommendation", "Recomendación de contratista"],
};
export type Destination = {
  source_kind: "client" | "gift";
  source_id: string;
  org_id: string;
  recipient_id: string;
};
export type RequestRoute = Destination & {
  homeowner_id: string;
  org_type: "agent" | "lender";
  company: string;
  professional: string;
  contact_name: string | null;
};
export type TopicRequest = Destination & {
  homeowner_id: string;
  topic: Topic;
  withdrawn_at: string | null;
  created_at: string;
  id: string;
};
export function sameRecipient(a: Destination, b: Destination) {
  return a.source_kind === b.source_kind && a.source_id === b.source_id &&
    a.org_id === b.org_id && a.recipient_id === b.recipient_id;
}

// Project only the chosen topic and the name the professional already entered.
export function requestInbox(routes: RequestRoute[], requests: TopicRequest[], userId: string,
  workspace: "agent" | "lender", orgId?: string) {
  return requests.flatMap(r => {
    if (r.recipient_id !== userId || r.withdrawn_at !== null || !topics.includes(r.topic)) return [];
    const route = routes.find(d => sameRecipient(r, d) && d.homeowner_id === r.homeowner_id &&
      d.org_type === workspace && (!orgId || d.org_id === orgId));
    return route ? [{ id: r.id, name: route.contact_name, company: route.company,
      topic: r.topic, requestedAt: r.created_at }] : [];
  });
}
