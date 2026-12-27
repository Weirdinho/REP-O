import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/state/AppContext';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme';
import { Card, ConfirmSheet, ErrorBanner, Field, Header, Icon, IconButton, ListRow, Row, Sheet, Text } from '@/components/ui';
import type { AIConversation, ChatMessage } from '@shared/types/repwise';
import { RichResponse } from '@/components/RichResponse';

const SUGGESTED = [
  'How do I perform a Barbell Back Squat with clean depth?',
  'What exercises target my upper chest effectively?',
  'What should I train today based on my recent workouts?',
  'How can I improve my training consistency on a busy week?',
];
const NUTRITION_PROMPTS = [
  'How is my protein intake supporting my training?',
  'Am I eating enough on my heavy training days?',
];

export default function CoachScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { user, notify } = useApp();
  const [configured, setConfigured] = useState(true);
  const [nutritionCap, setNutritionCap] = useState<boolean | null>(null);
  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [threads, setThreads] = useState(false);
  const [toDelete, setToDelete] = useState<AIConversation | null>(null);
  const [pending, setPending] = useState<string | null>(null); // optimistic user message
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

  const send = async (text: string) => {
    const msg = text.trim();
    if (!msg || sending) return;
    setError(null);
    setSending(true);
    setPending(msg);
    setInput('');
    try {
      const res = await api<{ conversation: AIConversation; reply: string; capabilities?: { nutrition?: boolean } }>('/api/ai/coach', {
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
    } finally {
      setPending(null);
      setSending(false);
    }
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
    ? [...messages, { id: 'pending', role: 'user', content: pending, createdAt: '' } as ChatMessage]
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
      {(nutritionAware ? [...SUGGESTED, ...NUTRITION_PROMPTS] : SUGGESTED).map((p) => (
        <Card key={p} onPress={() => void send(p)} style={{ padding: 14 }}>
          <Text v="small">{p}</Text>
        </Card>
      ))}
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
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
            onContentSizeChange={() => data.length > 0 && list.current?.scrollToEnd({ animated: true })}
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
                      <RichResponse content={m.content} />
                    </View>
                  )}
                </View>
              );
            }}
            ListFooterComponent={
              <View style={{ gap: 10 }}>
                {sending && (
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
            <Text v="caption" tone="accent" onPress={() => router.push('/subscription')} accessibilityRole="link">Learn more</Text>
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
          <IconButton
            name="send"
            label="Send message"
            onPress={() => void send(input)}
            color={t.onAccent}
            style={{ backgroundColor: t.accent, width: 46, height: 46, borderRadius: 14, opacity: sending || !input.trim() ? 0.5 : 1 }}
          />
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
