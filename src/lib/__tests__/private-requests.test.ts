import { describe, it, expect } from "vitest";
import { requestInbox, type RequestRoute, type TopicRequest } from "../private-requests";
import { sendTopic, withdrawTopic } from "../private-requests.server";

const route: RequestRoute = {
  homeowner_id: "owner", recipient_id: "agent", org_id: "office",
  source_kind: "gift", source_id: "invitation", org_type: "agent",
  company: "Office", professional: "Pat", contact_name: "Sam",
};
const request: TopicRequest = {
  ...route, id: "req", topic: "value", created_at: "2026-12-23", withdrawn_at: null,
};
const input = { ...route, topic: "value", consent: true } as const;

describe("private homeowner requests", () => {
  it("a claimed gift alone shares nothing", () => {
    expect(requestInbox([route], [], "agent", "agent")).toEqual([]);
  });
  it("only returns topic, date, request id and existing display names", () => {
    const extra = { ...request, note: "private", address: "private", equity: 58000 };
    expect(requestInbox([route], [extra], "agent", "agent")).toEqual([
      { id: "req", topic: "value", requestedAt: "2026-12-23", name: "Sam", company: "Office" },
    ]);
  });
  it("blocks another user, workspace and organization", () => {
    expect(requestInbox([route], [request], "other", "agent")).toEqual([]);
    expect(requestInbox([route], [request], "agent", "lender")).toEqual([]);
    expect(requestInbox([route], [request], "agent", "agent", "other")).toEqual([]);
  });
  it("hides stale, reassigned and withdrawn requests", () => {
    expect(requestInbox([], [request], "agent", "agent")).toEqual([]);
    for (const change of [{ homeowner_id: "other" }, { source_id: "other" }, { recipient_id: "other" }, { source_kind: "client" as const }]) {
      expect(requestInbox([{ ...route, ...change }], [request], "agent", "agent")).toEqual([]);
    }
    expect(requestInbox([route], [{ ...request, withdrawn_at: "today" }], "agent", "agent")).toEqual([]);
  });
  it("requires explicit permission and re-checks the destination", async () => {
    await expect(sendTopic({}, "owner", { ...input, consent: false as any })).rejects.toThrow("Permission");
    const db = { from() { return this; }, select() { return this; }, eq() { return this; }, data: [route] };
    await expect(sendTopic(db, "other", input)).rejects.toThrow("unavailable");
    await expect(sendTopic(db, "owner", { ...input, recipient_id: "other" })).rejects.toThrow("unavailable");
  });
  it("writes only the disclosure and routing fields, never a client or home", async () => {
    const db = {
      from(table: string) {
        if (table === "homeowner_request_routes") return this;
        expect(table).toBe("homeowner_topic_requests");
        return this;
      },
      data: [route], select() { return this; }, eq() { return this; },
      insert(row: unknown) {
        expect(row).toEqual({ homeowner_id: "owner", recipient_id: "agent", org_id: "office",
          source_id: "invitation", source_kind: "gift", topic: "value", disclosure_version: "topic-v1" });
        return { error: null };
      },
    };
    expect(await sendTopic(db, "owner", input)).toEqual({ ok: true });
  });
  it("limits withdrawal to the authenticated homeowner", async () => {
    const filters: Record<string,string> = {};
    const db = { from() { return this; }, update() { return this; },
      eq(k: string, v: string) { filters[k] = v; return this; }, is() { return { error: null }; } };
    await withdrawTopic(db, "owner", "req");
    expect(filters).toEqual({ id: "req", homeowner_id: "owner" });
  });
});
