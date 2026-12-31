import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/state/AppContext';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';
import { Card, ConfirmSheet, ErrorBanner, Field, Header, Icon, IconButton, ListRow, Row, Sheet, Text } from '@/components/ui';
import type { AIConversation, ChatMessage } from '@shared/types/repwise';
import { RichResponse, type ViewHandle } from '@/components/RichResponse';
import { SaveCoachPlan } from '@/components/SaveCoachPlan';
import type { SuggestionsResponse } from '@shared/utils/insightsClient';
import { streamCoachReply } from '@/lib/coachStream';
import { openPro } from '@/lib/pro';

/** Shown only while the personal questions load or if they cannot be loaded. */
const FALLBACK = ['How do I squat with clean depth?', 'How much protein do I need for my goal?', 'How can I stay consistent in a busy week?'];

export default function CoachScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { user, notify } = useApp();
  const [configured, setConfigured] = useState(true);
  const [nutritionCap, setNutritionCap] = useState<boolean | null>(null);
  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const { ask, from } = useLocalSearchParams<{ ask?: string; from?: string }>();
  const [suggestions, setSuggestions] = useState<string[] | null>(null);
  useEffect(() => {
    let gone = false;
    api<SuggestionsResponse>(`/api/ai/suggestions?screen=${encodeURIComponent(typeof from === 'string' ? from : '')}`)
      .then((r) => { if (!gone && r.suggestions.length) setSuggestions(r.suggestions.map((x) => x.text)); })
      .catch(() => { /* the general questions stay */ });
    return () => { gone = true; };
  }, [from]);
  // A question handed over from another screen is filled in, never sent by itself.
  const [input, setInput] = useState(typeof ask === 'string' ? ask : '');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [threads, setThreads] = useState(false);
  const [toDelete, setToDelete] = useState<AIConversation | null>(null);
  const [pending, setPending] = useState<string | null>(null); // optimistic user message
  const [live, setLive] = useState<string | null>(null); // the reply as it arrives ('' = connected, nothing yet)
  const abortRef = useRef<AbortController | null>(null);
  const follow = useRef(true); // keep the newest text in view while a reply is being written
  useEffect(() => () => abortRef.current?.abort(), []);
  const list = useRef<FlatList<ChatMessage>>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api<{ configured: boolean; conversations: AIConversation[]; capabilities?: { nutrition?: boolean } }>('/api/ai/conversations');
      setConfigured(res.configured);
      if (typeof res.capabilities?.nutrition === 'boolean') setNutritionCap(res.capabilities.nutrition);
      setConversations(res.conversations);
      setActiveId((cur) => cur ?? res.conversations[0]?.id ?? null);
    } catch (err) {
      setLoadError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const active = conversations.find((c) => c.id === activeId) ?? null;
  const messages: ChatMessage[] = active?.messages ?? [];

  const stop = () => abortRef.current?.abort();

  const syncThreads = async () => {
    try {
      const res = await api<{ conversations: AIConversation[] }>('/api/ai/conversations');
      setConversations(res.conversations);
    } catch {
      // keep what is on screen
    }
  };

  const send = async (text: string) => {
    const msg = text.trim();
    if (!msg || sending) return;
    setError(null);
    setSending(true);
    setPending(msg);
    setLive('');
    setInput('');
    follow.current = true;
    const ac = new AbortController();
    abortRef.current = ac;

    let convId = activeId;
    let title = msg.slice(0, 46);
    let acc = '';
    let timer: ReturnType<typeof setTimeout> | null = null;
    let finished = false;
    let finalIndex = -1;

    const result = await streamCoachReply({
      body: { conversationId: activeId, message: msg },
      signal: ac.signal,
      onMeta: (m) => { convId = m.conversationId; title = m.title; },
      onDelta: (d) => {
        acc += d;
        if (!timer) timer = setTimeout(() => { timer = null; setLive(acc); }, 60); // batch renders while chunks are arriving
      },
      onDone: (d) => {
        finished = true;
        const conv = d.conversation as AIConversation;
        finalIndex = conv.messages.length - 1;
        setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
        setActiveId(conv.id);
        if (typeof d.capabilities?.nutrition === 'boolean') setNutritionCap(d.capabilities.nutrition);
      },
    });
    if (timer) clearTimeout(timer);

    if (!result.ok && !finished) {
      const f = result.failure;
      if (f.kind === 'unsupported' && !f.partial) {
        // Live streaming is not possible on this connection: use the single-response endpoint.
        try {
          const res = await api<{ conversation: AIConversation; capabilities?: { nutrition?: boolean } }>('/api/ai/coach', {
            method: 'POST',
            body: { conversationId: activeId, message: msg },
          });
          setConversations((prev) => [res.conversation, ...prev.filter((c) => c.id !== res.conversation.id)]);
          setActiveId(res.conversation.id);
          if (typeof res.capabilities?.nutrition === 'boolean') setNutritionCap(res.capabilities.nutrition);
        } catch (err) {
          setError(errorMessage(err, 'REPWISE AI failed to respond.'));
          setInput(msg);
          if (err instanceof ApiError && err.data?.configured === false) setConfigured(false);
        }
      } else if (f.partial && convId) {
        // Keep what arrived on screen; the server has saved it as a partial reply as well.
        const now = new Date().toISOString();
        const base = conversations.find((c) => c.id === convId);
        const local = {
          ...(base ?? { id: convId, title, createdAt: now, updatedAt: now, messages: [] }),
          messages: [
            ...(base?.messages ?? []),
            { id: `local-u-${now}`, role: 'user', content: msg, createdAt: now },
            { id: `local-a-${now}`, role: 'assistant', content: acc, createdAt: now, partial: true },
          ],
        } as AIConversation;
        setConversations((prev) => [local, ...prev.filter((c) => c.id !== convId)]);
        setActiveId(convId);
        if (f.kind !== 'cancelled') setError(`${f.message} The part that arrived is shown above.`);
        setTimeout(syncThreads, 900);
      } else {
        if (f.kind !== 'cancelled') setError(f.message);
        setInput(msg);
        if (f.data?.configured === false) setConfigured(false);
      }
    }
    follow.current = false;
    abortRef.current = null;
    setPending(null);
    setLive(null);
    setSending(false);
    // A finished reply is read from its first line, not its last.
    if (finalIndex >= 0) setTimeout(() => list.current?.scrollToIndex({ index: finalIndex, viewPosition: 0, animated: true }), 120);
  };

  // Jump to a section of a long reply: measure the heading against the list's scroll content.
  const jumpTo = (view: ViewHandle) => {
    const scroller = list.current?.getNativeScrollRef?.();
    if (!scroller) return;
    view.measureLayout(
      scroller as never,
      (_x: number, y: number) => list.current?.scrollToOffset({ offset: Math.max(0, y - 8), animated: true }),
      () => {},
    );
  };

  const remove = async () => {
    if (!toDelete) return;
    const id = toDelete.id;
    try {
      await api(`/api/ai/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeId === id) setActiveId(null);
      notify('Conversation removed.', 'info');
    } catch (err) {
      notify(errorMessage(err, 'Could not remove the conversation.'), 'error');
    } finally {
      setToDelete(null);
    }
  };

  const nutritionAware = nutritionCap ?? user?.planTier === 'pro';
  const loc = user?.profile.location === 'Both' ? 'gym & home' : (user?.profile.location ?? 'gym').toLowerCase();
  const data: ChatMessage[] = pending
    ? [
        ...messages.filter((m) => !m.id.startsWith('local-')),
        { id: 'pending', role: 'user', content: pending, createdAt: '' } as ChatMessage,
        ...(live ? [{ id: 'live', role: 'assistant', content: live, createdAt: '' } as ChatMessage] : []),
      ]
    : messages;

  const empty = (
    <View style={{ gap: 16, paddingTop: 8 }}>
      <Row style={{ gap: 12 }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="sparkles" size={20} color={t.onAccent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text v="title">Ask REPWISE AI</Text>
          <Text v="small" tone="muted">Tailored to your {loc} equipment and training logs.</Text>
        </View>
      </Row>
      {(suggestions ?? FALLBACK).map((p) => (
        <Card key={p} onPress={() => void send(p)} style={{ padding: 14 }}>
          <Text v="small">{p}</Text>
        </Card>
      ))}
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
      <View style={{ flex: 1, paddingTop: insets.top, paddingHorizontal: 16 }}>
        <Header
          title="REPWISE AI Coach"
          subtitle={`Context: ${user?.profile.goal} (${user?.profile.experience})`}
          onBack={() => router.back()}
          right={
            <Row style={{ gap: 0 }}>
              <IconButton name="chatbubbles-outline" label="Saved threads" onPress={() => setThreads(true)} />
              <IconButton name="add" label="New thread" onPress={() => { setActiveId(null); setError(null); }} />
            </Row>
          }
        />
        {nutritionAware && (
          <View style={{ flexDirection: 'row', marginTop: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface }}>
              <Icon name="nutrition-outline" size={13} color={t.accentText} />
              <Text v="caption" tone="soft">Nutrition-aware</Text>
            </View>
          </View>
        )}
        {!configured && !loading && (
          <Card style={{ borderColor: '#F59E0B', marginTop: 8 }}>
            <Text v="bodyStrong">AI Coach Not Available Yet</Text>
            <Text v="small" tone="muted">Coaching replies are switched off for now. Your workouts, plans and progress tracking work as usual.</Text>
          </Card>
        )}
        {loadError && <ErrorBanner message={loadError} onRetry={load} />}
        {loading ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={t.accentText} size="large" /></View>
        ) : (
          <FlatList
            ref={list}
            data={data}
            keyExtractor={(m) => m.id}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingVertical: 12, gap: 10, flexGrow: 1 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onContentSizeChange={() => {
              if (data.length === 0) return;
              if (follow.current) list.current?.scrollToEnd({ animated: false });
            }}
            onScrollToIndexFailed={() => list.current?.scrollToEnd({ animated: true })}
            ListEmptyComponent={empty}
            renderItem={({ item: m }) => {
              const mine = m.role === 'user';
              return (
                <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
                  {mine ? (
                    <View style={{ maxWidth: '88%', borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: t.accent }}>
                      <Text selectable v="body" tone="onAccent" style={{ fontFamily: 'Manrope_600SemiBold' }}>{m.content}</Text>
                    </View>
                  ) : (
                    <View style={{ width: '100%', borderRadius: 18, borderTopLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }}>
                      <RichResponse content={m.content} streaming={m.id === 'live'} copyable partial={m.partial} onJump={jumpTo} />
                      {m.id !== 'live' && !m.partial ? <SaveCoachPlan content={m.content} /> : null}
                    </View>
                  )}
                </View>
              );
            }}
            ListFooterComponent={
              <View style={{ gap: 10 }}>
                {sending && !live && (
                  <View style={{ alignItems: 'flex-start' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 18, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface, paddingHorizontal: 14, paddingVertical: 10 }}>
                      <ActivityIndicator size="small" color={t.accentText} />
                      <Text v="small" tone="muted">Reviewing your profile and workout history...</Text>
                    </View>
                  </View>
                )}
                <ErrorBanner message={error} />
              </View>
            }
          />
        )}
        {!nutritionAware && (
          <Text v="caption" tone="muted" style={{ paddingTop: 8 }}>
            Coach can’t see your nutrition log on the Free plan — general nutrition advice is still available.{' '}
            <Text v="caption" tone="accent" onPress={() => openPro('coach_nutrition')} accessibilityRole="link">Learn more</Text>
          </Text>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 10), borderTopWidth: 1, borderTopColor: t.border }}>
          <View style={{ flex: 1 }}>
            <Field
              value={input}
              onChangeText={setInput}
              placeholder="Ask about form cues, splits, recovery..."
              accessibilityLabel="Message REPWISE AI Coach"
              multiline
              maxLength={4000}
              style={{ maxHeight: 120, minHeight: 46 }}
            />
          </View>
          {sending ? (
            <IconButton
              name="stop"
              label="Stop generating"
              onPress={stop}
              size={20}
              style={{ borderWidth: 1, borderColor: t.border, width: 46, height: 46, borderRadius: 14 }}
            />
          ) : (
            <IconButton
              name="send"
              label="Send message"
              onPress={() => void send(input)}
              color={t.onAccent}
              style={{ backgroundColor: t.accent, width: 46, height: 46, borderRadius: 14, opacity: !input.trim() ? 0.5 : 1 }}
            />
          )}
        </View>
      </View>

      <Sheet visible={threads} onClose={() => setThreads(false)} title="Saved Coaching Threads">
        {conversations.length === 0 ? (
          <Text v="small" tone="muted">Start a conversation — your thread will be saved automatically.</Text>
        ) : (
          conversations.map((c) => (
            <ListRow
              key={c.id}
              icon={c.id === activeId ? 'chatbubble' : 'chatbubble-outline'}
              title={c.title}
              subtitle={`${c.messages.length} messages`}
              onPress={() => { setActiveId(c.id); setError(null); setThreads(false); }}
              right={<IconButton name="trash-outline" label={`Delete thread ${c.title}`} color={t.danger} size={18} onPress={() => { setThreads(false); setTimeout(() => setToDelete(c), 350); }} />}
            />
          ))
        )}
      </Sheet>
      <ConfirmSheet
        visible={!!toDelete}
        title="Delete this thread?"
        body={toDelete?.title}
        confirmLabel="Delete"
        destructive
        onConfirm={remove}
        onClose={() => setToDelete(null)}
      />
    </KeyboardAvoidingView>
  );
}
