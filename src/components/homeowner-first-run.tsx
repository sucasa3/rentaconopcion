import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  Home,
  Loader2,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import type { HomeRecord } from "@/lib/home-record";
import { buildHomePlan, type PlanItem } from "@/lib/home-plan";
import { getHomePlanCloud, saveHomePlan } from "@/lib/home-plan.functions";
import { askAssistant } from "@/lib/assistant.functions";
import {
  FIRST_RUN_GOALS,
  pickDiscoveries,
  readFirstRun,
  writeFirstRun,
  type Discovery,
  type FirstRunGoal,
} from "@/lib/first-run";
import {
  FIRST_RUN_QUICK_REPLIES,
  detectFirstRunIntent,
  detectFirstRunPriority,
  rentalCashflowInputs,
  type FirstRunPriority,
  detectFirstRunUncertainty,
  nextFirstRunQuestion,
  proposeFirstRunActions,
  stripQuestions,
  type FirstRunActionSuggestion,
  type FirstRunIntent,
  type FirstRunQuestionId,
} from "@/lib/first-run-actions";

type StepId = "welcome" | "goals" | "conversation" | "plan";
type ChatMessage = { role: "user" | "assistant"; content: string };

const STEPS: StepId[] = ["welcome", "goals", "conversation", "plan"];

/** Welcome → goals → one compact conversation → selectable Home Plan actions. */
export function HomeownerFirstRun({
  userId,
  firstName,
  record,
  recordLoading,
  serviceLog,
}: {
  userId: string | null | undefined;
  firstName: string | null;
  record: HomeRecord | null;
  recordLoading: boolean;
  serviceLog: Parameters<typeof buildHomePlan>[2];
}) {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const runId = useRef(0);

  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [goals, setGoals] = useState<FirstRunGoal[]>([]);
  const [conversation, setConversation] = useState<ChatMessage[]>([]);
  const [intent, setIntent] = useState<FirstRunIntent>(null);
  const [exploring, setExploring] = useState(false);
  const [priority, setPriority] = useState<FirstRunPriority>(null);
  const [done, setDone] = useState(false);
  const [questionId, setQuestionId] = useState<FirstRunQuestionId>("initial");
  const [draft, setDraft] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiFailed, setAiFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const fetchCloud = useServerFn(getHomePlanCloud);
  const { data: cloud } = useQuery({
    queryKey: ["home-plan-cloud"],
    queryFn: () => fetchCloud(undefined),
    staleTime: 60_000,
    enabled: !!userId,
  });
  const save = useServerFn(saveHomePlan);
  const ask = useServerFn(askAssistant);

  // Opens by itself only for a homeowner who has never had a plan saved and
  // has not seen this on the device. Replay is always manual thereafter.
  useEffect(() => {
    if (!userId || !cloud || cloud.sourceHash !== null) return;
    if (readFirstRun(userId)) return;
    setOpen(true);
  }, [userId, cloud]);

  const plan = useMemo(
    () => (record ? buildHomePlan(record, new Date(), serviceLog ?? []) : null),
    [record, serviceLog],
  );
  const hasHome = !!record?.property.address;
  const discoveries = useMemo(
    () => (record && hasHome ? pickDiscoveries(record, plan, goals) : []),
    [record, hasHome, plan, goals],
  );
  const allItems = plan ? [...plan.next90Days, ...plan.next12Months, ...plan.next3to5Years] : [];
  const suggestions = useMemo(
    () => proposeFirstRunActions(plan, goals, intent, exploring, priority),
    [plan, goals, intent, exploring, priority],
  );

  const step = STEPS[Math.min(stepIndex, STEPS.length - 1)] ?? "welcome";
  const isLast = step === "plan";

  const money = (n: number) =>
    new Intl.NumberFormat(language === "es" ? "es-US" : "en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(n);
  const systemLabel = (key: string, fallback: string) => {
    const k = `care.system.${key}`;
    return k in en ? t(k as TranslationKey) : fallback;
  };

  function discoveryText(discovery: Discovery | undefined): string {
    if (!discovery) return t("fr.disc.none");
    const vars: Record<string, string | number> = { ...discovery.vars };
    for (const k of ["amount", "low", "high"]) {
      const value = vars[k];
      if (typeof value === "number") vars[k] = money(value);
    }
    if (discovery.systemKeys) {
      vars["systems"] = discovery.systemKeys
        .map((key) =>
          systemLabel(key, record?.physical.timeline.find((item) => item.key === key)?.label ?? key),
        )
        .join(", ");
    }
    return `${t(`fr.disc.${discovery.id}.title`, vars)} ${t(`fr.disc.${discovery.id}.body`, vars)}`;
  }

  function materialize(suggestion: FirstRunActionSuggestion): PlanItem {
    if (suggestion.kind === "goal") {
      const title = t(`fr.action.${suggestion.id}.title`);
      let vars: Record<string, string> | undefined;
      if (suggestion.id === "rental_cashflow") {
        // Names what is on file and what is missing; never a figure.
        const f = record?.financial;
        const inputs = rentalCashflowInputs(
          f ? { value: f.value.value, taxAmount: f.taxAmount, loanBalance: f.loanBalance, rate: f.rate } : null,
        );
        const list = (ids: typeof inputs.known) => ids.map((id) => t(`fr.cashflow.${id}`)).join(", ");
        vars = {
          known: inputs.known.length
            ? t("fr.cashflow.known", { items: list(inputs.known) })
            : t("fr.cashflow.known_none"),
          missing: list(inputs.missing),
        };
      }
      return {
        key: suggestion.key,
        title,
        why: t(`fr.action.${suggestion.id}.why`, vars),
        horizon: "next90Days",
        costBand: null,
        urgency: "low",
        category: null,
        source: "review",
        actionPath: suggestion.actionPath,
        actionTopic: title,
      };
    }

    const item = suggestion.item;
    if (language === "en") return item;
    if (item.source === "component") {
      const componentKey = item.key.split(":")[1] ?? "";
      const fallback = record?.physical.timeline.find((entry) => entry.key === componentKey)?.label ?? componentKey;
      return {
        ...item,
        title: t("fr.plan.component.title", { system: systemLabel(componentKey, fallback) }),
        why: t("fr.plan.component.why"),
      };
    }
    if (item.source === "seasonal") {
      const taskKey = item.key.split(":")[1] ?? "";
      const labelKey = `care.seasonal.${taskKey}.label`;
      const hintKey = `care.seasonal.${taskKey}.hint`;
      if (labelKey in en && hintKey in en) {
        return { ...item, title: t(labelKey as TranslationKey), why: t(hintKey as TranslationKey) };
      }
    }
    if (item.source === "finding") {
      return { ...item, title: t("fr.plan.finding.title"), why: t("fr.plan.finding.why") };
    }
    if (item.key === "review:value") {
      return { ...item, title: t("fr.plan.review.title"), why: t("fr.plan.review.why") };
    }
    return item;
  }

  const materializeAll = (items: FirstRunActionSuggestion[]) => items.map(materialize);
  const proposedItems = materializeAll(suggestions);
  const selectedItems = proposedItems.filter((item) => selectedKeys.includes(item.key));
  const replyCount = conversation.filter((message) => message.role === "user").length;
  const moveGoals = goals.includes("build_wealth") && goals.includes("prepare_to_move");
  const quickReplies = done ? [] : FIRST_RUN_QUICK_REPLIES[questionId];

  function start() {
    runId.current += 1;
    setGoals(userId ? (readFirstRun(userId)?.goals ?? []) : []);
    setConversation([]);
    setIntent(null);
    setExploring(false);
    setPriority(null);
    setDone(false);
    setQuestionId("initial");
    setDraft("");
    setSelectedKeys([]);
    setAiFailed(false);
    setAiBusy(false);
    setStepIndex(0);
    setOpen(true);
  }

  function close(completed: boolean) {
    runId.current += 1;
    if (userId) writeFirstRun(userId, goals, completed);
    setOpen(false);
    setStepIndex(0);
    setAiBusy(false);
  }

  const firstQuestion: FirstRunQuestionId = moveGoals ? "move_initial" : "initial";

  /** The assistant's acknowledgment (questions removed) followed by SuCasa's own question. */
  function withQuestion(text: string, question: FirstRunQuestionId): string {
    return [stripQuestions(text), t(`fr.conv.${question}`)].filter(Boolean).join("\n\n");
  }

  // The assistant only acknowledges; the app chooses the next question so the
  // quick answers always match it. The latest answer and the recent exchange
  // come first so the length cap can never cut them off.
  function conversationPrompt(
    history: ChatMessage[],
    question: FirstRunQuestionId,
    nextIntent: FirstRunIntent,
    uncertain: boolean,
  ): string {
    const latest = history[history.length - 1];
    const earlier = history
      .slice(0, -1)
      .slice(-3)
      .map((message) => `${message.role}: ${message.content.slice(-160)}`)
      .join("\n");
    const goalText = goals.map((goal) => t(`fr.goal.${goal}`)).join(", ") || "None selected";
    const p = record?.property;
    const property = [
      p?.address ? `Address: ${p.address}` : null,
      p?.yearBuilt ? `Year built: ${p.yearBuilt}` : null,
      record?.financial.value.value != null
        ? `Estimated value: ${money(record.financial.value.value)}`
        : null,
      `Relevant insight: ${discoveryText(discoveries[0])}`,
    ]
      .filter(Boolean)
      .join("; ")
      .slice(0, 300);
    return [
      "SuCasa first-run conversation. One request, one response.",
      language === "es" ? "Respond entirely in Spanish." : "Respond entirely in English.",
      latest
        ? `In at most two short sentences, acknowledge the homeowner's latest answer specifically: "${latest.content.slice(0, 300)}"`
        : "In at most two short sentences, share the relevant property insight.",
      `Do not ask any question. SuCasa adds the next question itself: "${t(`fr.conv.${question}`)}"`,
      uncertain
        ? "The homeowner is undecided and only exploring. Say that is fine. Do not assume a move, tenants, a move date or a deadline."
        : nextIntent
          ? `The homeowner is considering ${nextIntent === "sell" ? "selling" : "keeping the home as a rental"}. Treat it as an option they are weighing, not a decision.`
          : "",
      "Do not offer a full plan, schedule anything, claim to save anything, or turn estimated system ages into confirmed installation dates or remaining-life predictions. Label estimates.",
      earlier ? `Earlier conversation:\n${earlier}` : "",
      `Goals: ${goalText}`,
      `Authorized property snapshot: ${property}`,
    ]
      .filter(Boolean)
      .join("\n")
      .slice(0, 1000);
  }

  async function beginConversation() {
    const id = runId.current;
    setStepIndex(2);
    setConversation([]);
    setIntent(null);
    setExploring(false);
    setPriority(null);
    setDone(false);
    setQuestionId(firstQuestion);
    setAiFailed(false);
    setAiBusy(true);
    let text = discoveryText(discoveries[0]);
    let failed = false;
    try {
      const { answer } = await ask({
        data: { question: conversationPrompt([], firstQuestion, null, false) },
      });
      text = answer;
    } catch {
      failed = true;
    }
    if (runId.current !== id) return;
    setConversation([{ role: "assistant", content: withQuestion(text, firstQuestion) }]);
    setAiFailed(failed);
    setAiBusy(false);
  }

  function showPlan(
    nextIntent: FirstRunIntent = intent,
    nextExploring: boolean = exploring,
    nextPriority: FirstRunPriority = priority,
  ) {
    const items = materializeAll(proposeFirstRunActions(plan, goals, nextIntent, nextExploring, nextPriority));
    setSelectedKeys(items.map((item) => item.key));
    setStepIndex(3);
  }

  /** Records an answer and everything the plan reads from it, without any assistant call. */
  function absorb(content: string, explicitIntent?: Exclude<FirstRunIntent, null>) {
    const nextIntent = explicitIntent ?? detectFirstRunIntent(content) ?? intent;
    // A sell or rental answer is a lean, not a commitment; "just exploring"
    // stays in force until the homeowner names a path again.
    const uncertain = !explicitIntent && detectFirstRunUncertainty(content);
    const nextExploring = uncertain || (exploring && nextIntent === intent);
    const nextPriority = detectFirstRunPriority(content) ?? priority;
    const nextMessages: ChatMessage[] = [...conversation, { role: "user", content }];
    setConversation(nextMessages);
    setIntent(nextIntent);
    setExploring(nextExploring);
    setPriority(nextPriority);
    setDraft("");
    setAiFailed(false);
    return { nextIntent, uncertain, nextExploring, nextPriority, nextMessages };
  }

  /** Text typed but not sent still counts: it is recorded before the plan opens. */
  function openPlan() {
    if (aiBusy) return;
    const content = draft.trim();
    if (!content) return showPlan();
    const { nextIntent, nextExploring, nextPriority } = absorb(content);
    showPlan(nextIntent, nextExploring, nextPriority);
  }

  async function sendReply(text: string, explicitIntent?: Exclude<FirstRunIntent, null>) {
    const content = text.trim();
    if (!content || aiBusy) return;
    const id = runId.current;
    const { nextIntent, uncertain, nextExploring, nextPriority, nextMessages } = absorb(content, explicitIntent);

    // The opening question plus at most two follow-ups; no decorative summary call.
    const question = done
      ? null
      : nextFirstRunQuestion({
          answered: questionId,
          intent: nextIntent,
          uncertain,
          priorReplies: replyCount,
        });
    if (!question) {
      // The last answer is acknowledged in SuCasa's own words (no assistant
      // call) so the homeowner sees what it changed before opening the plan.
      const ack = [
        nextPriority ? t("fr.conv.ack_cashflow") : t("fr.conv.ack_done"),
        nextExploring ? t("fr.conv.ack_undecided") : "",
        t("fr.conv.ack_ready"),
      ]
        .filter(Boolean)
        .join(" ");
      setConversation([...nextMessages, { role: "assistant", content: ack }]);
      setDone(true);
      return;
    }

    setQuestionId(question);
    setAiBusy(true);
    let answer = "";
    let failed = false;
    try {
      ({ answer } = await ask({
        data: { question: conversationPrompt(nextMessages, question, nextIntent, nextExploring) },
      }));
    } catch {
      failed = true;
    }
    if (runId.current !== id) return;
    setConversation((current) => [...current, { role: "assistant", content: withQuestion(answer, question) }]);
    setAiFailed(failed);
    setAiBusy(false);
  }

  async function activate() {
    if (selectedItems.length === 0) return;
    setBusy(true);
    try {
      const selectedGoalItems = selectedItems.filter((item) => item.key.startsWith("goal:"));
      const merged = new Map<string, PlanItem>();
      for (const item of [...selectedGoalItems, ...allItems]) merged.set(item.key, item);
      await save({
        data: {
          sourceHash: plan?.sourceHash ?? "first-run-goals",
          language,
          homeCity: record?.property.address ?? null,
          yearBuilt: record?.property.yearBuilt ?? null,
          items: [...merged.values()],
          selectedKeys: selectedItems.map((item) => item.key),
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["home-plan-cloud"] });
      toast.success(t("fr.plan.activated"));
      close(true);
      navigate({ to: "/home-care", hash: "priorities" });
    } catch {
      toast.error(t("fr.plan.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    if (step === "goals") return beginConversation();
    if (isLast) return activate();
    setStepIndex((index) => index + 1);
  }

  const p = record?.property;
  const value = record?.financial.value.value ?? null;
  const facts: { label: string; value: string }[] = p
    ? [
        ...(p.yearBuilt != null ? [{ label: t("fr.welcome.built"), value: String(p.yearBuilt) }] : []),
        ...(p.beds != null ? [{ label: t("fr.welcome.beds"), value: String(p.beds) }] : []),
        ...(p.baths != null ? [{ label: t("fr.welcome.baths"), value: String(p.baths) }] : []),
        ...(p.sqft != null
          ? [{ label: t("fr.welcome.sqft"), value: p.sqft.toLocaleString(language) }]
          : []),
        ...(value != null ? [{ label: t("fr.welcome.value"), value: money(value) }] : []),
      ]
    : [];

  return (
    <>
      <button
        onClick={start}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
      >
        <Compass className="h-3.5 w-3.5 text-primary" /> {t("fr.trigger")}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-foreground/40 backdrop-blur-sm sm:place-items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("fr.trigger")}
            className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-border bg-card shadow-elevated sm:max-w-lg sm:rounded-3xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-surface-intelligence">
                  <Sparkles className="h-3.5 w-3.5 text-intelligence-accent" />
                </span>
                <p className="truncate text-sm font-semibold text-sucasa-navy">SuCasa</p>
                <p className="shrink-0 text-xs text-muted-foreground">
                  {t("fr.step", { n: stepIndex + 1, total: STEPS.length })}
                </p>
              </div>
              <button
                onClick={() => close(false)}
                aria-label={t("fr.close")}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-1.5 px-5 pt-3">
              {STEPS.map((item, index) => (
                <span
                  key={item}
                  className={`h-1 flex-1 rounded-full ${index <= stepIndex ? "bg-action-primary" : "bg-muted"}`}
                />
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
              {step === "welcome" && (
                <div>
                  <Say
                    title={firstName ? t("fr.welcome.hi", { name: firstName }) : t("fr.welcome.hi_noname")}
                    body={t("fr.welcome.body")}
                  />
                  <div className="mt-4 rounded-2xl border border-border bg-secondary/40 p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sucasa-navy text-primary-foreground">
                        <Home className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {t("fr.welcome.your_home")}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold leading-snug text-sucasa-navy">
                          {p?.address ?? (recordLoading ? t("fr.welcome.loading") : t("fr.welcome.no_address"))}
                        </p>
                      </div>
                    </div>
                    {facts.length > 0 && (
                      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                        {facts.map((fact) => (
                          <div key={fact.label} className="min-w-0">
                            <dt className="text-[11px] text-muted-foreground">{fact.label}</dt>
                            <dd className="truncate text-sm font-semibold tabular-nums">{fact.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                </div>
              )}

              {step === "goals" && (
                <div>
                  <Say title={t("fr.goals.title")} body={t("fr.goals.body")} />
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {FIRST_RUN_GOALS.map((goal) => {
                      const active = goals.includes(goal);
                      return (
                        <button
                          key={goal}
                          aria-pressed={active}
                          onClick={() =>
                            setGoals((current) =>
                              active ? current.filter((item) => item !== goal) : [...current, goal],
                            )
                          }
                          className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition ${
                            active
                              ? "border-action-primary bg-surface-intelligence text-sucasa-navy"
                              : "border-border hover:bg-secondary"
                          }`}
                        >
                          <span className="min-w-0">{t(`fr.goal.${goal}`)}</span>
                          <span
                            className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${
                              active
                                ? "border-action-primary bg-action-primary text-action-primary-foreground"
                                : "border-border"
                            }`}
                          >
                            {active && <Check className="h-3 w-3" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">{t("fr.goals.private")}</p>
                </div>
              )}

              {step === "conversation" && (
                <div>
                  <Say title={t("fr.conv.title")} />
                  <div className="mt-4 space-y-3" aria-live="polite">
                    {conversation.map((message, index) => (
                      <div
                        key={`${message.role}-${index}`}
                        className={`whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                          message.role === "assistant"
                            ? "border border-surface-intelligence-border bg-surface-intelligence text-foreground"
                            : "ml-8 bg-action-primary text-action-primary-foreground"
                        }`}
                      >
                        {message.content}
                      </div>
                    ))}
                    {aiBusy && (
                      <div className="flex items-center gap-2 rounded-2xl border border-border px-4 py-3 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> {t("fr.conv.thinking")}
                      </div>
                    )}
                  </div>
                  {aiFailed && (
                    <p role="status" className="mt-3 rounded-xl bg-secondary p-3 text-xs leading-relaxed text-muted-foreground">
                      {t("fr.conv.failed")}
                    </p>
                  )}

                  {!aiBusy && conversation[conversation.length - 1]?.role === "assistant" && quickReplies.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {quickReplies.map((reply) => (
                        <QuickReply
                          key={reply}
                          onClick={() =>
                            sendReply(
                              t(`fr.conv.${reply}` as TranslationKey),
                              reply === "sell" || reply === "rent" ? reply : undefined,
                            )
                          }
                        >
                          {t(`fr.conv.${reply}` as TranslationKey)}
                        </QuickReply>
                      ))}
                    </div>
                  )}

                  <form
                    className="mt-4 flex items-end gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void sendReply(draft);
                    }}
                  >
                    <label className="min-w-0 flex-1">
                      <span className="sr-only">{t("fr.conv.placeholder")}</span>
                      <textarea
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder={t("fr.conv.placeholder")}
                        rows={2}
                        maxLength={400}
                        disabled={aiBusy}
                        className="block w-full resize-none rounded-2xl border border-input bg-background px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                      />
                    </label>
                    <button
                      type="submit"
                      aria-label={t("fr.conv.send")}
                      disabled={aiBusy || !draft.trim()}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-action-primary text-action-primary-foreground disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                  <button
                    type="button"
                    onClick={openPlan}
                    className="mt-2 min-h-9 text-xs font-medium text-muted-foreground underline-offset-4 hover:underline"
                  >
                    {t("fr.conv.skip_question")}
                  </button>
                </div>
              )}

              {step === "plan" && (
                <div>
                  <Say title={t("fr.plan.title")} body={t("fr.plan.body")} />
                  {exploring && (
                    <p className="mt-3 rounded-xl bg-secondary p-3 text-xs leading-relaxed text-muted-foreground">
                      {t("fr.plan.exploring")}
                    </p>
                  )}
                  <ol className="mt-4 space-y-2">
                    {proposedItems.map((item, index) => {
                      const selected = selectedKeys.includes(item.key);
                      return (
                        <li key={item.key}>
                          <button
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              setSelectedKeys((current) =>
                                selected ? current.filter((key) => key !== item.key) : [...current, item.key],
                              )
                            }
                            className={`flex w-full gap-3 rounded-2xl border p-4 text-left transition ${
                              selected ? "border-action-primary bg-surface-intelligence" : "border-border hover:bg-secondary"
                            }`}
                          >
                            <span
                              className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                                selected
                                  ? "bg-action-primary text-action-primary-foreground"
                                  : "bg-secondary text-muted-foreground"
                              }`}
                            >
                              {selected ? <Check className="h-3.5 w-3.5" /> : index + 1}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-semibold leading-snug">{item.title}</span>
                              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{item.why}</span>
                              <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-sucasa-navy">
                                <span>{t(`fr.plan.h.${item.horizon}`)}</span>
                                {item.actionPath && <span>{t("fr.plan.open_action")}</span>}
                                {item.costBand && item.costBand.high > 0 && (
                                  <span className="text-muted-foreground">
                                    {t("fr.plan.cost", { low: money(item.costBand.low), high: money(item.costBand.high) })}
                                  </span>
                                )}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{t("fr.plan.note")}</p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                onClick={() => (stepIndex === 0 ? close(false) : setStepIndex((index) => index - 1))}
                disabled={busy || aiBusy}
                className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
              >
                {stepIndex === 0 ? (
                  t("fr.skip")
                ) : (
                  <>
                    <ArrowLeft className="h-4 w-4" /> {t("common.back")}
                  </>
                )}
              </button>
              {step === "conversation" ? (
                <button
                  onClick={openPlan}
                  disabled={aiBusy}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-primary-foreground disabled:opacity-50"
                >
                  {t("fr.conv.show_plan")} <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  onClick={next}
                  disabled={busy || aiBusy || (isLast && selectedItems.length === 0)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-action-primary px-5 text-sm font-semibold text-action-primary-foreground disabled:opacity-50"
                >
                  {isLast
                    ? busy
                      ? t("fr.plan.activating")
                      : t("fr.plan.activate")
                    : t("common.continue")}
                  {!isLast && <ArrowRight className="h-4 w-4" />}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function QuickReply({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-10 rounded-full border border-action-primary bg-card px-4 text-sm font-medium text-sucasa-navy hover:bg-surface-intelligence"
    >
      {children}
    </button>
  );
}

/** SuCasa speaking: one short line, optional supporting sentence. */
function Say({ title, body }: { title: string; body?: string }) {
  return (
    <div>
      <h2 className="text-xl font-semibold leading-tight tracking-tight text-sucasa-navy">{title}</h2>
      {body && <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>}
    </div>
  );
}
