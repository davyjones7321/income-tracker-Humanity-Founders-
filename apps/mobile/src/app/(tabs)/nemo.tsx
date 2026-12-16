import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import NemoMascot3D from '@/components/three/NemoMascot3D';
import { moodForBalance } from '@/components/three/types';
import type { NemoMood } from '@/components/three/types';
import { Badge, Body, Button, Card, ContentWidth, IconButton, Notice, Screen, Title } from '@/components/ui';
import { api, ApiError } from '@/services/api';
import { formatDate } from '@/services/format';
import type { ChatMessage, ChatThread } from '@/services/types';
import { colors, radius, shadows, spacing, typography } from '@/theme/tokens';

const DEFAULT_PROMPTS = [
  'How much do I have left this month?',
  'Where am I spending the most?',
  'Can I afford a $500 trip?',
  'How much am I spending on subscriptions?',
];

export default function NemoScreen() {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_PROMPTS);
  const [composer, setComposer] = useState('');
  const [mood, setMood] = useState<NemoMood>('idle');
  const [baselineMood, setBaselineMood] = useState<NemoMood>('happy');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showThreads, setShowThreads] = useState(false);

  const loadThreads = useCallback(async (preferredId?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const [{ threads: list }, dash] = await Promise.all([
        api.chat.threads.list(),
        api.finance.dashboard('this_month').catch(() => null),
      ]);
      if (dash) {
        const bMood = moodForBalance(dash.available, dash.income.total);
        setBaselineMood(bMood);
        setMood(bMood);
      }

      let targetList = list;
      if (targetList.length === 0) {
        const created = await api.chat.threads.create('Money check-in');
        targetList = [created.thread];
      }
      setThreads(targetList);

      const nextId =
        preferredId && targetList.some((t) => t.id === preferredId) ? preferredId : targetList[0].id;
      setActiveThreadId(nextId);

      const detail = await api.chat.threads.messages(nextId);
      setMessages(detail.messages);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not load conversations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  const selectThread = async (id: string) => {
    setActiveThreadId(id);
    setShowThreads(false);
    setError(null);
    try {
      const detail = await api.chat.threads.messages(id);
      setMessages(detail.messages);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not load thread.');
    }
  };

  const handleNewThread = async () => {
    setError(null);
    try {
      const { thread } = await api.chat.threads.create(`Check-in ${threads.length + 1}`);
      setThreads((prev) => [thread, ...prev]);
      setActiveThreadId(thread.id);
      setMessages([]);
      setSuggestions(DEFAULT_PROMPTS);
      setShowThreads(false);
      setMood('happy');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not create conversation.');
    }
  };

  const handleDeleteThread = async (id: string) => {
    setError(null);
    try {
      await api.chat.threads.remove(id);
      const remaining = threads.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        await loadThreads(null);
      } else {
        setThreads(remaining);
        if (activeThreadId === id) {
          await selectThread(remaining[0].id);
        }
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not delete conversation.');
    }
  };

  const handleSend = async (textOverride?: string) => {
    const content = (textOverride ?? composer).trim();
    if (!content || sending) return;
    setSending(true);
    setError(null);
    setMood('thinking');
    if (!textOverride) setComposer('');

    try {
      let threadId = activeThreadId;
      if (!threadId) {
        const { thread } = await api.chat.threads.create('Money check-in');
        threadId = thread.id;
        setActiveThreadId(threadId);
        setThreads((prev) => [thread, ...prev]);
      }
      const res = await api.chat.threads.send(threadId, content);
      setMessages((prev) => [...prev, ...res.messages]);
      if (res.reply?.suggestions?.length) {
        setSuggestions(res.reply.suggestions);
      }
      setMood('talking');
      setTimeout(() => setMood(baselineMood), 1800);
      const { threads: refreshed } = await api.chat.threads.list();
      setThreads(refreshed);
    } catch (caught) {
      setMood('alert');
      setError(caught instanceof ApiError ? caught.message : 'Nemo could not reply right now.');
    } finally {
      setSending(false);
    }
  };

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;

  return (
    <Screen contentStyle={styles.content}>
      <ContentWidth>
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Nemo AI</Text>
            <Title variant="hero">Ask anything</Title>
          </View>
          <View style={styles.headerActions}>
            <Button
              label={showThreads ? 'Hide chats' : `History (${threads.length})`}
              size="sm"
              variant="secondary"
              icon="chatbubbles-outline"
              fullWidth={false}
              onPress={() => setShowThreads((v) => !v)}
            />
            <IconButton icon="add" label="New chat" tone="teal" onPress={() => void handleNewThread()} />
          </View>
        </View>

        {error ? <Notice tone="alert" message={error} style={styles.notice} /> : null}

        {showThreads ? (
          <Card style={styles.threadDrawer}>
            <Text style={typography.heading}>Conversation history</Text>
            {threads.map((t) => {
              const selected = t.id === activeThreadId;
              return (
                <View key={t.id} style={[styles.threadRow, selected && styles.threadRowActive]}>
                  <Pressable style={styles.threadSelect} onPress={() => void selectThread(t.id)}>
                    <Text style={styles.threadTitle}>{t.title}</Text>
                    <Text style={styles.threadMeta} numberOfLines={1}>
                      {t.lastMessage ?? `${t.messageCount} messages · ${formatDate(t.updatedAt)}`}
                    </Text>
                  </Pressable>
                  <IconButton
                    icon="trash-outline"
                    label={`Delete ${t.title}`}
                    tone="coral"
                    size={34}
                    onPress={() => void handleDeleteThread(t.id)}
                  />
                </View>
              );
            })}
          </Card>
        ) : null}

        <View style={styles.stage}>
          <View style={styles.stageGlow} />
          <NemoMascot3D
            size={190}
            mood={mood}
            interactive
            onTap={() => setMood((cur) => (cur === 'happy' ? 'celebrating' : 'happy'))}
          />
          <View style={styles.stageBadgeRow}>
            <Badge
              label={
                mood === 'thinking'
                  ? 'Checking your numbers…'
                  : mood === 'talking'
                    ? 'Answering from your profile'
                    : activeThread?.title ?? 'Grounded in your real data'
              }
              tone={mood === 'alert' ? 'alert' : 'positive'}
              icon="sparkles-outline"
            />
          </View>
        </View>

        <View style={styles.chatList}>
          {loading ? (
            <Card style={styles.loadingCard}>
              <ActivityIndicator color={colors.teal} />
              <Body muted>Loading conversation…</Body>
            </Card>
          ) : messages.length === 0 ? (
            <Card>
              <Text style={typography.heading}>Grounded in your real numbers</Text>
              <Body muted style={styles.emptyBody}>
                Ask about your remaining balance, top categories, subscriptions, or whether a purchase fits your month.
              </Body>
            </Card>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <View key={msg.id} style={[styles.bubbleWrap, isUser ? styles.bubbleUserWrap : styles.bubbleBotWrap]}>
                  <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot]}>
                    <Text style={[styles.bubbleText, isUser && styles.bubbleUserText]}>{msg.content}</Text>
                    {!isUser && msg.metadata?.source ? (
                      <Text style={styles.bubbleMeta}>
                        {msg.metadata.intent ? `${msg.metadata.intent} · ` : ''}
                        {msg.metadata.source === 'llm' ? 'AI grounded' : 'Verified math'}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </View>

        <View style={styles.promptWrap}>
          {suggestions.slice(0, 4).map((prompt) => (
            <Pressable
              key={prompt}
              onPress={() => void handleSend(prompt)}
              style={({ pressed }) => [styles.promptChip, pressed && styles.pressed]}
            >
              <Ionicons name="sparkles-outline" size={14} color={colors.tealDeep} />
              <Text style={styles.promptText}>{prompt}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.composerRow}>
          <TextInput
            value={composer}
            onChangeText={setComposer}
            placeholder="Ask Nemo about your money…"
            placeholderTextColor={colors.inkFaint}
            style={styles.input}
            onSubmitEditing={() => void handleSend()}
            returnKeyType="send"
          />
          <Button
            label="Send"
            size="sm"
            icon="arrow-up"
            loading={sending}
            disabled={!composer.trim() || sending}
            fullWidth={false}
            onPress={() => void handleSend()}
          />
        </View>
      </ContentWidth>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  headerCopy: { flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  eyebrow: { ...typography.label, color: colors.tealDeep, marginBottom: 4 },
  notice: { marginBottom: spacing.md },
  threadDrawer: { gap: spacing.xs, marginBottom: spacing.md },
  threadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  threadRowActive: { backgroundColor: colors.tealTint, borderColor: colors.teal },
  threadSelect: { flex: 1 },
  threadTitle: { ...typography.heading, fontSize: 14 },
  threadMeta: { ...typography.caption, color: colors.inkMuted },
  stage: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
    overflow: 'hidden',
    ...shadows.card,
  },
  stageGlow: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: colors.tealSoft,
    opacity: 0.45,
    top: -40,
  },
  stageBadgeRow: { marginTop: spacing.xs },
  chatList: { gap: spacing.sm, marginBottom: spacing.md },
  loadingCard: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  emptyBody: { marginTop: spacing.xs },
  bubbleWrap: { flexDirection: 'row' },
  bubbleUserWrap: { justifyContent: 'flex-end' },
  bubbleBotWrap: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '86%',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 4,
  },
  bubbleUser: { backgroundColor: colors.teal },
  bubbleBot: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bubbleText: { ...typography.body, fontSize: 14, lineHeight: 20, color: colors.ink },
  bubbleUserText: { color: colors.white, fontWeight: '600' },
  bubbleMeta: { ...typography.caption, fontSize: 11, color: colors.inkFaint },
  promptWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.md },
  promptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.tealTint,
    borderWidth: 1,
    borderColor: '#C8F2EC',
  },
  promptText: { fontSize: 12, fontWeight: '600', color: colors.tealDeep },
  pressed: { opacity: 0.8 },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingLeft: spacing.md,
    paddingRight: 6,
    paddingVertical: 6,
    ...shadows.card,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
    paddingVertical: 6,
  },
});
