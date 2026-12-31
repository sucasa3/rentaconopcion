import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { logOutcome } from "@/lib/nba.functions";
import { logLenderOutcome } from "@/lib/lender-workspace.functions";
import { canSetReminder } from "@/lib/discovery-outcome";
import {
  ALL_OUTCOME_STAGES,
  OUTCOME_STAGES,
  outcomeLabel,
  type ManualOutcomeStage,
} from "@/lib/next-best-action";

type Props = {
  name: string;
  lastOutcome: string | null;
  nextStepDueAt: string | null;
} & ({ audience: "agent"; opportunityId: string } | { audience: "lender"; clientId: string });

export function DiscoveryOutcome(props: Props) {
  const { audience, name, lastOutcome, nextStepDueAt } = props;
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<ManualOutcomeStage | "">("");
  const qc = useQueryClient();
  const agent = useServerFn(logOutcome);
  const lender = useServerFn(logLenderOutcome);
  const previous = ALL_OUTCOME_STAGES.find((s) => s === lastOutcome);
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      if (!stage) throw new Error("Choose an outcome.");
      const date = String(form.get("date") ?? "") || undefined;
      const note = String(form.get("note") ?? "").trim() || undefined;
      const discovery = {
        date,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      };
      if (props.audience === "agent") {
        await agent({
          data: { audience: "agent", opportunityId: props.opportunityId, stage, discovery, note },
        });
      } else {
        await lender({ data: { clientId: props.clientId, stage, discovery, note } });
      }
    },
    onSuccess: async () => {
      toast.success("Outcome saved for " + name);
      setOpen(false);
      setStage("");
      await Promise.all(
        [
          [audience + "-discovery"],
          ["action-queue", audience],
          ["business-tasks", audience],
          ["business-funnel", audience],
          ["business-overview", audience],
          ...(audience === "lender" ? [["lender-workspace"]] : []),
        ].map((queryKey) => qc.invalidateQueries({ queryKey })),
      );
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="mt-3 border-t border-border pt-2" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {previous && (
          <p className="text-xs text-muted-foreground">
            Last outcome · {outcomeLabel(previous, audience)}
            {nextStepDueAt && (
              <>
                {" "}
                · Next step due{" "}
                {new Date(nextStepDueAt).toLocaleDateString("en-US", { dateStyle: "medium" })}
              </>
            )}
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={save.isPending}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setStage("");
          }}
        >
          {open ? "Cancel" : "Log outcome"}
        </Button>
      </div>
      {open && (
        <form
          className="mt-3 space-y-3 text-sm"
          aria-label={"Outcome for " + name}
          onSubmit={(e) => {
            e.preventDefault();
            if (!save.isPending) save.mutate(new FormData(e.currentTarget));
          }}
        >
          <label className="block font-medium">
            What happened?
            <select
              required
              className="mt-1 block w-full rounded-lg border bg-background p-2"
              value={stage}
              onChange={(e) => setStage(e.target.value as ManualOutcomeStage | "")}
            >
              <option value="">Choose an outcome</option>
              {OUTCOME_STAGES.map((s) => (
                <option key={s} value={s}>
                  {outcomeLabel(s, audience)}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-medium">
            Notes (optional)
            <textarea
              name="note"
              rows={2}
              maxLength={500}
              className="mt-1 block w-full rounded-lg border bg-background p-2"
            />
          </label>
          {canSetReminder(stage) && (
            <label className="block font-medium">
              Follow-up date (optional)
              <input
                type="date"
                name="date"
                className="mt-1 block max-w-full rounded-lg border bg-background p-2"
              />
            </label>
          )}
          {stage === "not_interested" && (
            <p>
              {audience === "agent" ? "This dismisses the opportunity." : "This pauses outreach."}
            </p>
          )}
          <p className="text-xs text-muted-foreground">Saving does not contact the homeowner.</p>
          <Button type="submit" size="sm" disabled={!stage || save.isPending}>
            {save.isPending ? "Saving…" : "Save outcome"}
          </Button>
        </form>
      )}
    </div>
  );
}
