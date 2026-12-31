import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MatchupSpotlight } from "./matchup-spotlight";
import type { ComponentProps } from "react";
function render(snapshot: ComponentProps<typeof MatchupSpotlight>["snapshot"]) {
  return renderToStaticMarkup(
    <MatchupSpotlight
      name="Sample"
      address={null}
      score={0}
      label="Match score"
      category="Review"
      why="Requested review"
      signals={["Requested review", "Check timing", "Check timing"]}
      snapshot={snapshot}
      direct="Hidden question"
    >
      Review
    </MatchupSpotlight>,
  );
}
it("omits missing information and does not expose a direct opener without an authorized opener", () => {
  const html = render({});
  for (const phrase of [
    "Copy opener",
    "Hidden question",
    "Match score",
    "On record",
    "Est. balance",
  ])
    expect(html).not.toContain(phrase);
  expect(html.match(/Check timing/g)).toHaveLength(1);
  expect(html.match(/Requested review/g)).toHaveLength(1);
});
it("never reconstructs withheld equity or LTV", () => {
  const html = render({
    value: 500000,
    balance: 300000,
    equity: 200000,
    ltv: 60,
    withheld: "Needs verification",
  });
  expect(html).toContain("Needs verification");
  for (const phrase of ["$200,000", "mu-bar", "Est. LTV"]) expect(html).not.toContain(phrase);
});
it("distinguishes confirmed purchase dates from loan age and inferred equity", () => {
  const html = render({ value: 500000, equity: 500000, inferred: true, loanAge: 4 });
  expect(html).toContain("Confirm with the homeowner");
  expect(html).not.toContain("Purchase on record");
  expect(html).not.toContain("mu-bar");
  const saved = render({ value: 500000, equity: 200000, purchase: "2021-09-01" });
  expect(saved).toContain("40%");
  expect(saved).toContain("Sep 2021");
});
it("only charts ordered, disclosed history", () => {
  const history = [
    { year: 2021, equity: 100000 },
    { year: 2023, equity: 150000 },
  ];
  const facts = { equity: 150000, history };
  expect(render(facts)).toContain("Equity journey");
  for (const input of [
    { ...facts, withheld: "Review required" },
    { ...facts, inferred: true },
    { ...facts, history: history.slice(1) },
    { ...facts, history: [...history].reverse() },
  ])
    expect(render(input)).not.toContain("Equity journey");
});

it("shows the immediate plan once without requesting AI at render", () => {
  const html = renderToStaticMarkup(
    <MatchupSpotlight
      name="Sample"
      address={null}
      score={85}
      label="Priority"
      category="Review"
      why="Requested review"
      lastConversation="Asked for options."
      signals={[" requested REVIEW!", "Asked for options", "Confirm timing."]}
      snapshot={{ value: 100000 }}
      plan={{
        id: "test",
        approach: "Confirm timing",
        confirm: "Confirm timing.",
        prepare: () => {
          throw new Error("automatic request");
        },
      }}
    >
      Actions
    </MatchupSpotlight>,
  );
  expect(html.match(/confirm timing/gi)).toHaveLength(1);
  expect(html.match(/asked for options/gi)).toHaveLength(1);
  expect(html.match(/requested review/gi)).toHaveLength(1);
  expect(html.indexOf("Why now")).toBeLessThan(html.indexOf("SuCasa AI briefing"));
  expect(html.indexOf("SuCasa AI briefing")).toBeLessThan(html.indexOf("Est. value"));
  expect(html).toContain("Prepare me for this conversation");
});
