import { expect, it } from "vitest";
import { todayAnalysis } from "./discovery-status";

it("does not describe queued imports as running", () => {
  expect(todayAnalysis(Array(141).fill({ status: "pending" })))
    .toEqual({ waiting: 141, running: 0, needsReview: 0 });
});

it("separates active analysis from waiting and review jobs", () => {
  expect(todayAnalysis(["processing", "running", "pending", "failed", "needs_review", "skipped", "done"]
    .map(status => ({ status })))).toEqual({ waiting: 1, running: 2, needsReview: 2 });
});

it("does not infer completed analysis from an empty queue", () => {
  expect(todayAnalysis([])).toEqual({ waiting: 0, running: 0, needsReview: 0 });
});
