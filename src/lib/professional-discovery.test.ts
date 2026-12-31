import { expect, it } from "vitest";
import { summarizeRankedBook } from "./ranked-report";
import { grossValue } from "./transaction-value";
import { buildNarrative } from "./opportunity-narrative";
import { emptyClientFacts } from "./client-facts";
import { matchupActionFor } from "./matchup-actions";

it("summarizes ranked reasons without identities or extrapolation", () => {
  const rows = ["Equity", "Timing", "Equity"].map((categoryLabel) => ({
    categoryLabel,
    clientId: "private",
  }));
  expect(summarizeRankedBook(rows, true)).toEqual({
    limited: true,
    total: 3,
    groups: [
      { label: "Equity", count: 2 },
      { label: "Timing", count: 1 },
    ],
  });
  expect(summarizeRankedBook([], false).total).toBe(0);
});
it("uses different compensation units and never supplies a default rate", () => {
  expect(grossValue("450000", "2.5", "2", "percent")).toBe(22500);
  expect(grossValue("375000", "100", "3", "bps")).toBe(11250);
  expect(grossValue("375000", "", "3", "bps")).toBeNull();
  expect(grossValue("100", "0", "1", "percent")).toBe(0);
});
it("rejects invalid financial inputs", () => {
  for (const fields of [
    ["-1", "3", "1"],
    ["100", "101", "2"],
    ["100", "2", "1.5"],
    ["100", "2", "0"],
    ["", "2", "1"],
  ])
    expect(grossValue(fields[0], fields[1], fields[2], "percent")).toBeNull();
  expect(grossValue("1", "10001", "1", "bps")).toBeNull();
});
it("uses recorded permits for agent conversations without claiming completed work", () => {
  const facts = { ...emptyClientFacts("a"), permitCount: 1, lastPermitDate: "2025-04-01" };
  const categories = ["permit_activity"];
  const n = buildNarrative({ role: "agent", facts, categories });
  expect(n.play).toBe("improvements");
  expect(n.whyNow).toContain("2025-04-01");
  expect(matchupActionFor("agent", "permit_activity").question).toMatch(/project/);
  expect(buildNarrative({ role: "agent", categories, facts: emptyClientFacts("a") }).play).not.toBe(
    "improvements",
  );
  expect(JSON.stringify(buildNarrative({ role: "lender", facts, categories }))).not.toMatch(
    /permit|2025-04-01/i,
  );
});

it("requires supporting lien evidence and leaves payoff unconfirmed", () => {
  const input = {
    role: "agent" as const,
    categories: ["free_and_clear"],
    facts: emptyClientFacts("test"),
  };
  expect(buildNarrative(input).play).not.toBe("verify_record");
  const verified = buildNarrative({
    ...input,
    facts: { ...input.facts, lienStatus: "likely_paid_off" },
  });
  expect(verified.play).toBe("verify_record");
  expect(verified.whyNow).toContain("no active lien was found");
  expect(verified.openerSeed).not.toMatch(/paid off|mortgage|lien/i);
});
