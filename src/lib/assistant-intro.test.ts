import { describe, expect, it } from "vitest";
import { assistantIntro } from "./assistant-intro";
import { priorityAction } from "./priority-prompts";

const t = (key: string, vars?: Record<string, string | number>) => (vars ? `${key}|${Object.values(vars).join(",")}` : key);

describe("assistantIntro", () => {
  it("never mentions equity when it is unknown and never shows more than three questions", () => {
    const r = assistantIntro(
      {
        firstName: "Ana",
        goals: ["reduce_expenses", "improve_home"],
        priority: { key: "goal:explore_options", title: "Compare", actionPath: "/assistant" },
        value: "$400,000",
        equity: null,
        systems: [{ key: "roof", status: "overdue", source: "year_built" }],
      },
      t as never,
    );
    expect(r.greeting).toBe("assistant.intro.hi|Ana");
    expect(r.lines.join(" ")).not.toContain("equity");
    expect(r.lines).toContain("assistant.intro.value_only|$400,000");
    expect(r.questions).toHaveLength(3);
    expect(r.questions[0]).toBe("priority.q.compare");
  });

  it("stays useful with nothing on record", () => {
    const r = assistantIntro({ firstName: null, goals: [], priority: null, value: null, equity: null, systems: [] }, t as never);
    expect(r.greeting).toBe("assistant.intro.hi_plain");
    expect(r.lines).toEqual([]);
    expect(r.questions).toEqual(["assistant.q.next"]);
  });
});

describe("priorityAction", () => {
  it("gives the comparison priority its own question and label", () => {
    expect(priorityAction("goal:explore_options", "/assistant")).toEqual({ label: "priority.cta.compare", question: "priority.q.compare" });
  });
  it("labels money and system priorities specifically, without a question", () => {
    expect(priorityAction("goal:review_money", "/money")).toEqual({ label: "priority.cta.equity" });
    expect(priorityAction("component:water_heater")).toEqual({ label: "priority.cta.review_system", system: "water_heater" });
    expect(priorityAction("seasonal:hvac_filter")).toBeNull();
  });
});
