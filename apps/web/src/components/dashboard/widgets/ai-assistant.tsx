'use client';

/**
 * AI Assistant widget — a real chat surface wired to the BFF (`/api/assistant`).
 * When that endpoint isn't available in the environment, it responds honestly
 * that the assistant isn't connected yet rather than faking an answer. Drop in
 * the gateway route later and this widget works unchanged.
 */
import * as React from 'react';
import { Sparkles, SendHorizonal } from 'lucide-react';
import { Button, Input, cn } from '@rocketcrm/ui';
import { api } from '@/lib/api-client';
import { WidgetCard } from '../widget-card';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const UNAVAILABLE =
  "I'm not connected in this environment yet. Once the assistant service is enabled, I'll answer here.";

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `m_${Math.random().toString(36).slice(2)}`;
}

export function AiAssistant() {
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [input, setInput] = React.useState('');
  const [pending, setPending] = React.useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = input.trim();
    if (!prompt || pending) return;

    setMessages((prev) => [...prev, { id: newId(), role: 'user', text: prompt }]);
    setInput('');
    setPending(true);
    try {
      const res = await api.post<{ reply?: string }>('/assistant', { prompt });
      const reply = res.data?.reply ?? UNAVAILABLE;
      setMessages((prev) => [...prev, { id: newId(), role: 'assistant', text: reply }]);
    } catch {
      setMessages((prev) => [...prev, { id: newId(), role: 'assistant', text: UNAVAILABLE }]);
    } finally {
      setPending(false);
    }
  };

  return (
    <WidgetCard
      title="AI assistant"
      icon={<Sparkles className="size-4 text-muted-foreground" />}
      contentClassName="flex flex-col gap-3"
    >
      <div className="flex max-h-44 min-h-24 flex-col gap-2 overflow-y-auto">
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Ask about your projects, tasks or this week&apos;s plan.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={cn(
                'max-w-[85%] rounded-lg px-3 py-1.5 text-sm',
                m.role === 'user'
                  ? 'self-end bg-primary text-primary-foreground'
                  : 'self-start bg-muted text-foreground',
              )}
            >
              {m.text}
            </div>
          ))
        )}
        {pending && <p className="self-start text-xs text-muted-foreground">Thinking…</p>}
      </div>

      <form onSubmit={send} className="flex items-center gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask the assistant…"
          aria-label="Message the assistant"
          disabled={pending}
        />
        <Button type="submit" size="icon" disabled={pending || !input.trim()} aria-label="Send">
          <SendHorizonal className="size-4" />
        </Button>
      </form>
    </WidgetCard>
  );
}
