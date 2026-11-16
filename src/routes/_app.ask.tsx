import { createFileRoute } from "@tanstack/react-router";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { useRepoContext } from "@/components/repo-context";
import { RepoSelect } from "@/components/repo-picker";
import { GraphModeNote, PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_app/ask")({
  head: () => ({
    meta: [
      { title: "Ask CodeWhy — CODEWHY" },
      { name: "description", content: "Ask why code exists and get evidence-backed answers." },
      { property: "og:title", content: "Ask CodeWhy — CODEWHY" },
      { property: "og:description", content: "Ask why code exists and get evidence-backed answers." },
    ],
  }),
  component: AskPage,
});

const SUGGESTIONS = [
  "Why did we switch the cache from Redis to Valkey?",
  "What caused the June order API outage?",
  "Why are invoice totals denormalized?",
];

function AskPage() {
  const { selected } = useRepoContext();
  const [sessionId, setSessionId] = useState<string | null>(null);
  useEffect(() => { setSessionId(crypto.randomUUID()); }, [selected?.id]);
  return (
    <div className="flex h-[calc(100vh-6rem)] flex-col">
      <PageHeader title="Ask CodeWhy" subtitle="Answers are grounded in graph evidence. CodeWhy refuses when evidence is insufficient." right={<RepoSelect />} />
      <GraphModeNote repo={selected} />
      {sessionId ? <ChatWindow key={sessionId} sessionId={sessionId} repositoryId={selected?.id ?? null} isSample={Boolean(selected?.isSample)} onReset={() => setSessionId(crypto.randomUUID())} /> : null}
    </div>
  );
}

function ChatWindow({ sessionId, repositoryId, isSample, onReset }: { sessionId: string; repositoryId: string | null; isSample: boolean; onReset: () => void }) {
  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/ask", body: { repositoryId } }), [repositoryId]);
  const { messages, sendMessage, status, stop } = useChat({
    id: sessionId,
    transport,
    onError: (e) => toast.error(e.message.includes("429") ? "Rate limited — try again shortly." : e.message.includes("402") ? "AI credits exhausted." : e.message || "Request failed"),
  });
  const busy = status === "submitted" || status === "streaming";
  return (
    <div className="glass mt-3 flex min-h-0 flex-1 flex-col rounded-2xl">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent>
          {!messages.length ? (
            <div className="py-10 text-center">
              <p className="font-display text-lg font-semibold">Why does this code exist?</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {(isSample ? SUGGESTIONS : ["Why was the most recent architectural change made?", "Which decisions were superseded and why?"]).map((s) => (
                  <Button key={s} variant="outline" size="sm" onClick={() => sendMessage({ text: s })}>{s}</Button>
                ))}
              </div>
            </div>
          ) : null}
          {messages.map((m) => (
            <Message key={m.id} from={m.role}>
              <MessageContent>
                {m.parts.map((p, i) => p.type === "text" ? (m.role === "assistant" ? <MessageResponse key={i}>{p.text}</MessageResponse> : <span key={i}>{p.text}</span>) : null)}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" ? <Shimmer>Traversing the knowledge graph…</Shimmer> : null}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="border-t border-glass-border p-3">
        <PromptInput onSubmit={(msg) => { if (msg.text?.trim()) void sendMessage({ text: msg.text }); }}>
          <PromptInputTextarea placeholder="Ask why a decision was made…" />
          <PromptInputFooter className="justify-between">
            <Button type="button" variant="ghost" size="sm" onClick={onReset}>New chat</Button>
            <PromptInputSubmit status={status} onStop={stop} disabled={!busy && false} />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
