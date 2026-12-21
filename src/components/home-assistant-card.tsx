import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { askAssistant } from "@/lib/assistant.functions";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Sparkles } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { useHomeRecord } from "@/hooks/use-home-record";
import { useHomeIntel } from "@/hooks/use-home-intel";
import { getHomePlanCloud } from "@/lib/home-plan.functions";
import { useHomeownerGoals } from "@/hooks/use-homeowner-goals";
import { assistantIntro } from "@/lib/assistant-intro";
import { HomeownerFirstRun } from "@/components/homeowner-first-run";

type Msg = { id: string; role: "user" | "assistant"; content: string };

export function HomeAssistantCard({ topic }: { topic?: string } = {}) {
  const { t, language } = useLanguage();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [status, setStatus] = useState<"ready" | "submitted" | "error">("ready");
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const askFn = useServerFn(askAssistant);
  const seeded = useRef(false);

  // Everything the opening uses is already loaded for Home and Care (same cached
  // reads); opening the assistant never calls the model.
  const [who, setWho] = useState<{ id: string; firstName: string | null; address: string | null } | null>(null);
  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: p } = await supabase
        .from("profiles")
        .select("full_name, address, city, state, zip")
        .eq("id", u.user.id)
        .maybeSingle();
      setWho({
        id: u.user.id,
        firstName: (p?.full_name ?? "").trim().split(/\s+/)[0] || null,
        address: p?.address ? [p.address, p.city, p.state, p.zip].filter(Boolean).join(", ") : null,
      });
    })();
  }, []);
  const { record, isLoading: recordLoading } = useHomeRecord(who?.address ?? null);
  // The exact figures the Home screen shows (same cached read), never a second calculation.
  const { intel } = useHomeIntel();
  // Saved to the account, so the opening is the same on every device.
  const { goals: savedGoals } = useHomeownerGoals(who?.id);
  const fetchCloud = useServerFn(getHomePlanCloud);
  const { data: cloud } = useQuery({
    queryKey: ["home-plan-cloud"],
    queryFn: () => fetchCloud(undefined),
    staleTime: 60_000,
    enabled: !!who,
  });
  const money = (n: number | null | undefined) =>
    n == null
      ? null
      : new Intl.NumberFormat(language === "es" ? "es-US" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
  const saved = (cloud?.selectedKeys ?? [])
    .filter((key) => !cloud?.state[key])
    .map((key) => cloud?.items.find((item) => item.key === key))
    .find((item) => !!item);
  const intro = assistantIntro(
    {
      firstName: who?.firstName ?? null,
      goals: savedGoals.goals,
      priority: saved
        ? { key: saved.key, title: saved.title, ...(saved.actionPath ? { actionPath: saved.actionPath } : {}) }
        : null,
      value: money(intel?.money.value),
      equity: money(intel?.money.equity),
      systems: (record?.physical.timeline ?? []).filter((item) =>
        ["roof", "hvac", "water_heater", "electrical"].includes(item.key),
      ),
    },
    t,
  );


  const send = async (text: string) => {
    const question = text.trim();
    if (!question || status === "submitted") return;
    setError(null);
    setStatus("submitted");
    const userMsg: Msg = { id: crypto.randomUUID(), role: "user", content: question };
    setMessages((prev) => [...prev, userMsg]);
    try {
      const { answer } = await askFn({ data: { question } });
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", content: answer },
      ]);
      setStatus("ready");
    } catch (e) {
      const msg = (e as Error).message || t("assistant.error");
      setError(msg);
      setStatus("error");
    } finally {
      setTimeout(() => textareaRef.current?.focus(), 0);
    }
  };

  const onSubmit = (m: PromptInputMessage) => {
    void send(m.text);
  };

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  // Opened from a saved priority: the homeowner's own question is asked as written.
  useEffect(() => {
    if (!topic || seeded.current) return;
    seeded.current = true;
    void send(topic);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic]);


  return (
    <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{t("assistant.title")}</h2>
        <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-medium text-accent-foreground">
          {t("assistant.beta")}
        </span>
      </div>

      <HomeownerFirstRun
        userId={who?.id}
        firstName={who?.firstName ?? null}
        record={record}
        recordLoading={recordLoading}
        serviceLog={[]}
        goalsOnly
      />

      {messages.length === 0 && status !== "submitted" ? (
        <div data-testid="assistant-intro">
          <div className="mt-4 rounded-2xl border border-surface-intelligence-border bg-surface-intelligence p-4">
            <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-intelligence-accent" aria-hidden /> {intro.greeting}
            </p>
            {intro.lines.length ? (
              <ul className="mt-2 space-y-1 text-sm leading-relaxed text-foreground">
                {intro.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">{t("assistant.intro.empty")}</p>
            )}
          </div>
          <p className="mt-4 text-xs font-bold uppercase tracking-wide text-muted-foreground">{t("assistant.intro.suggested")}</p>
          <div className="mt-2 space-y-2">
            {intro.questions.map((question) => (
              <button
                key={question}
                onClick={() => send(question)}
                className="min-h-11 w-full rounded-2xl border border-border p-3 text-left text-sm hover:bg-secondary"
              >
                {question}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-4 flex h-[min(62dvh,36rem)] min-h-[320px] flex-col overflow-hidden rounded-2xl border border-border">
          <Conversation className="flex-1">
            <ConversationContent className="!p-3">
              {messages.map((m) => (
                <Message key={m.id} from={m.role}>
                  {m.role === "assistant" ? (
                    <MessageContent className="!bg-transparent !p-0">
                      <MessageResponse>{m.content}</MessageResponse>
                    </MessageContent>
                  ) : (
                    <MessageContent className="!bg-primary !text-primary-foreground">
                      {m.content}
                    </MessageContent>
                  )}
                </Message>
              ))}

              {status === "submitted" ? (
                <Message from="assistant">
                  <MessageContent className="!bg-transparent !p-0">
                    <Shimmer>{t("assistant.thinking")}</Shimmer>
                  </MessageContent>
                </Message>
              ) : null}
            </ConversationContent>
            <ConversationScrollButton />
          </Conversation>
        </div>
      )}

      {error ? (
        <p className="mt-2 rounded-lg border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive">
          {error}
        </p>
      ) : null}

      <div className="mt-3">
        <PromptInput onSubmit={onSubmit}>
          <PromptInputTextarea
            ref={textareaRef}
            placeholder={t("assistant.placeholder")}
            disabled={status === "submitted"}
            rows={1}
            className="min-h-11 py-2.5 pr-14"
          />
          <PromptInputFooter className="absolute bottom-1 right-1 w-auto justify-end p-0">
            <PromptInputSubmit status={status === "submitted" ? "submitted" : undefined} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
