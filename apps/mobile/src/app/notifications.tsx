import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge, Body, Button, Card, ContentWidth, IconButton, Notice, Screen, Title } from '@/components/ui';
import { api, ApiError } from '@/services/api';
import { formatDate } from '@/services/format';
import type { NotificationItem } from '@/services/types';
import { colors, radius, spacing, typography } from '@/theme/tokens';

export default function NotificationsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.notifications.list();
      setItems(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReadAll = async () => {
    try {
      await api.notifications.readAll();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not mark notifications read.');
    }
  };

  const handleTap = async (item: NotificationItem) => {
    if (!item.isRead) {
      try {
        await api.notifications.read(item.id);
        setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // Navigate even if read marker fails.
      }
    }
    const route = item.targetRoute;
    if (route === '/money' || route === '/nemo' || route === '/goals' || route === '/home' || route === '/settings') {
      router.push(route);
    } else {
      router.push('/home');
    }
  };

  return (
    <Screen contentStyle={styles.content}>
      <ContentWidth>
        <View style={styles.header}>
          <IconButton icon="arrow-back" label="Back" onPress={() => router.back()} />
          <View style={styles.headerCopy}>
            <Title variant="title">Notifications</Title>
            <Text style={styles.caption}>{unreadCount} unread</Text>
          </View>
          {unreadCount > 0 ? (
            <Button label="Mark all read" size="sm" variant="ghost" fullWidth={false} onPress={() => void handleReadAll()} />
          ) : null}
        </View>

        {error ? <Notice tone="alert" message={error} style={styles.notice} /> : null}

        {loading ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator color={colors.teal} />
            <Body muted>Loading alerts…</Body>
          </Card>
        ) : items.length === 0 ? (
          <Card>
            <Body muted>You are all caught up. Budget and savings reminders will appear here.</Body>
          </Card>
        ) : (
          <View style={styles.list}>
            {items.map((item) => (
              <Pressable key={item.id} onPress={() => void handleTap(item)}>
                <Card style={[styles.itemCard, !item.isRead && styles.itemUnread]}>
                  <View style={styles.itemRow}>
                    <View style={styles.iconCircle}>
                      <Ionicons
                        name={item.type.includes('alert') ? 'alert-circle-outline' : 'notifications-outline'}
                        size={18}
                        color={item.type.includes('alert') ? colors.coral : colors.tealDeep}
                      />
                    </View>
                    <View style={styles.itemBody}>
                      <View style={styles.itemTitleRow}>
                        <Text style={styles.itemTitle}>{item.title}</Text>
                        {!item.isRead ? <Badge label="New" tone="info" /> : null}
                      </View>
                      <Body muted>{item.body}</Body>
                      <Text style={styles.caption}>{formatDate(item.createdAt)}</Text>
                    </View>
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        )}
      </ContentWidth>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxxl },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  headerCopy: { flex: 1 },
  caption: { ...typography.caption, color: colors.inkMuted },
  notice: { marginBottom: spacing.md },
  loadingCard: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  list: { gap: spacing.sm },
  itemCard: { gap: spacing.xs },
  itemUnread: { borderColor: colors.teal, backgroundColor: colors.tealTint },
  itemRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  itemBody: { flex: 1, gap: 4 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  itemTitle: { ...typography.heading, fontSize: 15, flex: 1 },
});
