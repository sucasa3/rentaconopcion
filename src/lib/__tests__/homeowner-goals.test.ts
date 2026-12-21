import { describe, expect, it } from "vitest";
import { NO_GOALS, closeGoals, parseGoalsDetail, shouldInviteGoals } from "@/lib/homeowner-goals";

const NOW = "2026-12-21T00:00:00.000Z";

describe("homeowner goals saved to the account", () => {
  it("invites once: not after an answer, a skip, or when a plan already exists", () => {
    expect(shouldInviteGoals(NO_GOALS, false)).toBe(true);
    expect(shouldInviteGoals(NO_GOALS, true)).toBe(false);
    expect(shouldInviteGoals(closeGoals(NO_GOALS, [], false, NOW), false)).toBe(false);
    expect(shouldInviteGoals(closeGoals(NO_GOALS, ["build_wealth"], true, NOW), false)).toBe(false);
  });

  it("records a skip separately from an answer and leaves the walkthrough unfinished", () => {
    const skipped = closeGoals(NO_GOALS, [], false, NOW);
    expect(skipped).toEqual({ goals: [], status: "skipped", completedAt: null });
    const answered = closeGoals(skipped, ["reduce_expenses", "improve_home"], true, NOW);
    expect(answered).toEqual({ goals: ["reduce_expenses", "improve_home"], status: "answered", completedAt: NOW });
  });

  it("closing early never erases goals answered before", () => {
    const answered = closeGoals(NO_GOALS, ["build_wealth"], true, NOW);
    expect(closeGoals(answered, [], false, "2027-01-01T00:00:00.000Z")).toEqual(answered);
  });

  it("reads a saved row back the same and treats unknown data as never asked", () => {
    const answered = closeGoals(NO_GOALS, ["build_wealth"], true, NOW);
    expect(parseGoalsDetail({ ...answered, updatedAt: NOW })).toEqual(answered);
    expect(parseGoalsDetail({ goals: ["not_a_goal"], status: "answered" })).toEqual({ goals: [], status: "skipped", completedAt: null });
    expect(parseGoalsDetail(null)).toEqual(NO_GOALS);
    expect(parseGoalsDetail({ goals: ["build_wealth"] })).toEqual(NO_GOALS);
  });
});
