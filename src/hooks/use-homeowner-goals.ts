import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyGoals, saveMyGoals } from "@/lib/homeowner-goals.functions";
import { NO_GOALS, type GoalsRecord } from "@/lib/homeowner-goals";
import { readFirstRun } from "@/lib/first-run";

export const HOMEOWNER_GOALS_QUERY_KEY = ["homeowner-goals"] as const;

/**
 * Goals from the homeowner's account. Answers that an earlier version kept only
 * on this device are moved to the account once, the first time nothing is saved.
 */
export function useHomeownerGoals(userId: string | null | undefined) {
  const qc = useQueryClient();
  const fetchGoals = useServerFn(getMyGoals);
  const saveGoals = useServerFn(saveMyGoals);
  const query = useQuery({
    queryKey: HOMEOWNER_GOALS_QUERY_KEY,
    queryFn: () => fetchGoals(undefined),
    staleTime: 5 * 60_000,
    enabled: !!userId,
  });

  async function save(next: GoalsRecord) {
    qc.setQueryData(HOMEOWNER_GOALS_QUERY_KEY, next);
    try {
      const saved = await saveGoals({ data: { goals: next.goals, completedAt: next.completedAt } });
      qc.setQueryData(HOMEOWNER_GOALS_QUERY_KEY, saved);
    } catch (error) {
      await qc.invalidateQueries({ queryKey: HOMEOWNER_GOALS_QUERY_KEY });
      throw error;
    }
  }

  const moved = useRef(false);
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!userId || !query.data || query.data.status !== null || moved.current) return;
    const device = readFirstRun(userId);
    if (!device) return;
    moved.current = true;
    void saveRef.current({ goals: device.goals, status: device.goals.length ? "answered" : "skipped", completedAt: device.completedAt }).catch(() => {
      moved.current = false;
    });
  }, [userId, query.data]);

  // While device-only answers are being moved, the account is not yet "never asked".
  const moving = !!userId && query.data?.status === null && !!readFirstRun(userId);
  return { goals: query.data ?? NO_GOALS, loaded: query.isSuccess && !moving, save };
}
