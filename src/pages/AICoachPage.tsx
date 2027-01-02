import { clearCoachAsk, coachFrom, peekCoachAsk } from '../utils/coachAsk';
import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Bot, Plus, Send, Square, Trash2, Utensils } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, streamHeaders } from '../utils/api';
import { streamCoach } from '../utils/coachStream';
import type { AIConversation, ChatMessage } from '../types/repwise';
import { RichResponse } from '../components/RichResponse';
import { SaveCoachPlan } from '../components/SaveCoachPlan';
import type { SuggestionsResponse } from '../utils/insightsClient';

/** Shown only while the personal questions load or if they cannot be loaded. */
const FALLBACK_PROMPTS = ['How do I squat with clean depth?', 'How much protein do I need for my goal?', 'How can I stay consistent in a busy week?'];

export const AICoachPage: React.FC = () => {
  const { user, notify, openPro, removeWithUndo } = useApp();
  const [nutritionAware, setNutritionAware] = useState(user?.planTier === 'pro');
  const [configured, setConfigured] = useState(true);
  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [input, setInput] = useState(peekCoachAsk);
  useEffect(clearCoachAsk, []);
  const [suggestions, setSuggestions] = useState<string[] | null>(null);
  useEffect(() => {
    let gone = false;
    apiRequest<SuggestionsResponse>(`/api/ai/suggestions?screen=${encodeURIComponent(coachFrom() ?? '')}`)
      .then((r) => { if (!gone && r.suggestions.length) setSuggestions(r.suggestions.map((x) => x.text)); })
      .catch(() => { /* the general questions stay */ });
    return () => { gone = true; };
  }, []);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limited, setLimited] = useState(false);
  const [loading, setLoading] = useState(true);
  // Live reply state: what the athlete just sent and the reply as it arrives.
  const [pendingUser, setPendingUser] = useState<string | null>(null);
  const [live, setLive] = useState<{ text: string; phase: 'connecting' | 'generating' } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const liveRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    if (sending) liveRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [sending]);

  useEffect(() => {
    let mounted = true;
    apiRequest<{ configured: boolean; conversations: AIConversation[]; capabilities?: { nutrition: boolean } }>('/api/ai/conversations')
      .then((res) => {
        if (!mounted) return;
        setConfigured(res.configured);
        if (res.capabilities) setNutritionAware(res.capabilities.nutrition);
        setConversations(res.conversations);
        if (res.conversations[0]) setActiveConvId(res.conversations[0].id);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;
  const lastReply = useRef<HTMLDivElement | null>(null);
  const lastId = activeConv?.messages[activeConv.messages.length - 1]?.id;
  // Bring a new reply into view from its first line, so long answers are read top-down.
  useEffect(() => {
    if (lastId) lastReply.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [lastId]);

  const refreshConversations = async () => {
    try {
      const res = await apiRequest<{ conversations: AIConversation[] }>('/api/ai/conversations');
      setConversations(res.conversations);
    } catch {
      // keep what is on screen
    }
  };

  const stop = () => abortRef.current?.abort();

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);
    setSending(true);
    setPendingUser(trimmed);
    setLive({ text: '', phase: 'connecting' });
    setInput('');
    const ac = new AbortController();
    abortRef.current = ac;

    let convId = activeConvId;
    let title = trimmed.slice(0, 46);
    let acc = '';
    let raf = 0;
    let finished = false;
    const flush = () => {
      raf = 0;
      setLive({ text: acc, phase: 'generating' });
    };

    const result = await streamCoach({
      fetchImpl: (url, init) => fetch(url, { ...init, credentials: 'same-origin' }),
      url: '/api/ai/coach/stream',
      headers: streamHeaders(),
      body: { conversationId: activeConvId, message: trimmed },
      signal: ac.signal,
      onMeta: (m) => {
        convId = m.conversationId;
        title = m.title;
      },
      onDelta: (t) => {
        acc += t;
        if (!raf) raf = requestAnimationFrame(flush); // one render per frame, however fast chunks arrive
      },
      onDone: (d) => {
        finished = true;
        const conv = d.conversation as AIConversation;
        setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
        setActiveConvId(conv.id);
        if (d.capabilities?.nutrition !== undefined) setNutritionAware(Boolean(d.capabilities.nutrition));
      },
    });
    if (raf) cancelAnimationFrame(raf);

    if (!result.ok && !finished) {
      const f = result.failure;
      setLimited(f.status === 429);
      if (f.kind === 'unsupported' && !f.partial) {
        // The connection does not allow live streaming (for example a buffering proxy): use the single-response endpoint.
        try {
          const res = await apiRequest<{ conversation: AIConversation; capabilities?: { nutrition: boolean } }>('/api/ai/coach', {
            method: 'POST',
            body: JSON.stringify({ conversationId: activeConvId, message: trimmed }),
          });
          setConversations((prev) => [res.conversation, ...prev.filter((c) => c.id !== res.conversation.id)]);
          setActiveConvId(res.conversation.id);
          if (res.capabilities) setNutritionAware(res.capabilities.nutrition);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'REPWISE AI failed to respond.');
          setInput(trimmed);
          if ((err as { data?: { configured?: boolean } }).data?.configured === false) setConfigured(false);
        }
      } else if (f.partial && convId) {
        // Keep what arrived on screen; the server has saved it as a partial reply too.
        const now = new Date().toISOString();
        const base = conversations.find((c) => c.id === convId);
        const local: AIConversation = {
          ...(base ?? { id: convId, title, createdAt: now, updatedAt: now, messages: [] }),
          messages: [
            ...(base?.messages ?? []),
            { id: `local-u-${now}`, role: 'user', content: trimmed, createdAt: now } as ChatMessage,
            { id: `local-a-${now}`, role: 'assistant', content: acc, createdAt: now, partial: true } as ChatMessage,
          ],
        } as AIConversation;
        setConversations((prev) => [local, ...prev.filter((c) => c.id !== convId)]);
        setActiveConvId(convId);
        if (f.kind !== 'cancelled') setError(`${f.message} The part that arrived is shown above.`);
        window.setTimeout(refreshConversations, 900);
      } else {
        if (f.kind !== 'cancelled') setError(f.message);
        setInput(trimmed);
        if (f.data?.configured === false) setConfigured(false);
      }
    }
    abortRef.current = null;
    setPendingUser(null);
    setLive(null);
    setSending(false);
  };

  const handleDeleteConv = (id: string) => {
    const at = conversations.findIndex((c) => c.id === id), conv = conversations[at], wasOpen = activeConvId === id;
    if (!conv) return;
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (wasOpen) setActiveConvId(null);
    removeWithUndo('Conversation deleted.', {
      path: `/api/ai/conversations/${id}`,
      affects: /^\/api\/ai\/conversations/,
      restore: () => { setConversations((prev) => (prev.some((c) => c.id === id) ? prev : [...prev.slice(0, at), conv, ...prev.slice(at)])); if (wasOpen) setActiveConvId((now) => now ?? id); },
      failedText: 'The conversation could not be deleted.',
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#5A635C] dark:text-[#929B94]">
            Personalized Form & Programming Guidance · Context: {user?.profile.goal} ({user?.profile.experience})
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold">REPWISE AI Coach</h1>
            {nutritionAware && (
              <span className="inline-flex items-center gap-1 rounded-md border border-black/12 dark:border-white/12 px-2 py-1 text-[11px] font-semibold text-[#5A635C] dark:text-[#929B94]">
                <Utensils className="h-3 w-3 text-[#B7F36B]" aria-hidden="true" /> Nutrition-aware
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setActiveConvId(null);
            setError(null);
          }}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-black/12 dark:border-white/12 px-3.5 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          <span>New Thread</span>
        </button>
      </div>

      {!configured && !loading && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
          <div>
            <p className="font-semibold text-amber-800 dark:text-amber-300">AI Coach Not Available Yet</p>
            <p className="mt-0.5 text-amber-900 dark:text-amber-200/80">
              Coaching replies are switched off for now. Your workouts, plans and progress tracking work as usual.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Conversation History */}
        <div className="lg:col-span-4 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] p-4 space-y-3 h-fit">
          <h2 className="font-display text-sm font-bold">Saved Coaching Threads</h2>
          {loading ? (
            <div className="space-y-2">
              <div className="h-10 rounded-xl bg-black/5 dark:bg-white/5 animate-pulse" />
              <div className="h-10 rounded-xl bg-black/5 dark:bg-white/5 animate-pulse" />
            </div>
          ) : conversations.length === 0 ? (
            <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
              Start a conversation below—your thread will be saved automatically.
            </p>
          ) : (
            <div className="space-y-1.5">
              {conversations.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition ${
                    activeConvId === c.id
                      ? 'bg-[#B7F36B] text-[#0B0D0C] font-semibold'
                      : 'hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveConvId(c.id)}
                    className="flex-1 text-left truncate min-h-[32px]"
                  >
                    {c.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteConv(c.id)}
                    aria-label={`Delete thread ${c.title}`}
                    className="p-1 opacity-70 hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Active Chat Panel */}
        <div className="lg:col-span-8 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#151917] flex flex-col min-h-[460px]">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {!activeConv ? (
              <div className="space-y-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#B7F36B] text-[#0B0D0C]">
                    <Bot className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold">Ask REPWISE AI</h2>
                    <p className="text-xs text-[#5A635C] dark:text-[#929B94]">
                      Tailored to your{' '}
                      {user?.profile.location === 'Both'
                        ? 'gym & home'
                        : (user?.profile.location ?? 'gym').toLowerCase()}{' '}
                      equipment and training logs.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(suggestions ?? FALLBACK_PROMPTS).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => sendMessage(p)}
                      disabled={sending}
                      className="rounded-xl border border-black/10 dark:border-white/10 p-3.5 text-left text-xs font-medium hover:border-[#B7F36B] transition"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeConv.messages.map((m, idx) => {
                const isLast = idx === activeConv.messages.length - 1;
                return m.role === 'user' ? (
                  <div key={m.id} ref={isLast ? lastReply : undefined} className="flex justify-end">
                    <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[#B7F36B] px-4 py-2.5 text-sm font-medium leading-relaxed text-[#0B0D0C]">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div key={m.id} ref={isLast ? lastReply : undefined} className="flex items-start gap-2.5 scroll-mt-2">
                    <div aria-hidden="true" className="mt-1 hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#B7F36B] text-[#0B0D0C] sm:flex">
                      <Bot className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 max-w-full flex-1 rounded-2xl rounded-tl-md border border-black/10 bg-[#F6F7F4] px-4 py-3.5 dark:border-white/10 dark:bg-[#1D221F] sm:max-w-[94%]">
                      <RichResponse content={m.content} idPrefix={`${m.id}-`} copyable partial={m.partial} />
                      {!m.partial && <SaveCoachPlan content={m.content} />}
                    </div>
                  </div>
                );
              })
            )}

            {pendingUser && !activeConv?.messages.some((m) => m.id.startsWith('local-')) && (
              <div className="flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[#B7F36B] px-4 py-2.5 text-sm font-medium leading-relaxed text-[#0B0D0C]">
                  {pendingUser}
                </div>
              </div>
            )}
            {sending && live && (
              <div ref={liveRef} className="flex items-start gap-2.5">
                <div aria-hidden="true" className="mt-1 hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#B7F36B] text-[#0B0D0C] sm:flex">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="min-w-0 max-w-full flex-1 rounded-2xl rounded-tl-md border border-black/10 bg-[#F6F7F4] px-4 py-3.5 dark:border-white/10 dark:bg-[#1D221F] sm:max-w-[94%]">
                  {live.text ? (
                    <RichResponse content={live.text} idPrefix="live-" streaming />
                  ) : (
                    <p className="flex items-center gap-2 text-xs text-[#5A635C] dark:text-[#929B94]">
                      <span aria-hidden="true" className="inline-flex gap-1">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#B7F36B]" />
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#B7F36B] [animation-delay:150ms]" />
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#B7F36B] [animation-delay:300ms]" />
                      </span>
                      Reviewing your profile and workout history...
                    </p>
                  )}
                </div>
              </div>
            )}
            <div role="status" aria-live="polite" className="sr-only">
              {sending ? (live?.text ? 'REPWISE AI is writing a reply' : 'REPWISE AI is thinking') : ''}
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400">
                {error}
                {limited && !nutritionAware && <button type="button" onClick={() => openPro('coach_training')} className="mt-1 block min-h-[44px] font-semibold underline underline-offset-4">What Pro adds to the coach</button>}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="border-t border-black/8 dark:border-white/8 p-3.5 flex items-center gap-2.5 max-lg:sticky max-lg:bottom-[var(--app-nav)] max-lg:z-10 max-lg:bg-white max-lg:dark:bg-[#151917]"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about form cues, splits, recovery, or progression..."
              aria-label="Message REPWISE AI Coach"
              className="flex-1 min-h-[44px] rounded-xl border border-black/12 dark:border-white/12 bg-transparent px-4 text-sm focus:border-[#B7F36B] focus:outline-none"
            />
            {sending ? (
              <button
                type="button"
                onClick={stop}
                aria-label="Stop generating"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-black/15 px-4 text-xs font-semibold dark:border-white/20"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[#B7F36B] px-4 text-xs font-semibold text-[#0B0D0C] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </form>
          {!nutritionAware && !loading && (
            <p className="px-4 pb-3 text-[11px] text-[#5A635C] dark:text-[#929B94]">
              Coach can't see your nutrition log on the Free plan — general nutrition advice is still available.{' '}
              <button type="button" onClick={() => openPro('coach_nutrition')} className="hit relative font-semibold underline hover:text-[#111412] dark:hover:text-[#F4F6F2]">
                Learn more
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
