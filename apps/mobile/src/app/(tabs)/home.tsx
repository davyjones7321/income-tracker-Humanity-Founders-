import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import NemoMascot3D from '@/components/three/NemoMascot3D';
import { moodForBalance } from '@/components/three/types';
import type { NemoMood } from '@/components/three/types';
import {
  Avatar,
  Badge,
  Body,
  Button,
  Card,
  ContentWidth,
  IconButton,
  Money,
  Notice,
  Screen,
  SectionHeader,
  Title,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { api, ApiError } from '@/services/api';
import { formatMoney, formatPercent } from '@/services/format';
import type { Dashboard, Insight, MonthlyPeriodKey } from '@/services/types';
import { colors, radius, shadows, spacing, typography } from '@/theme/tokens';

const TONE_MAP: Record<Insight['tone'], 'positive' | 'info' | 'warning' | 'alert'> = {
  positive: 'positive',
  info: 'info',
  warning: 'warning',
  alert: 'alert',
};

const INSIGHT_ICONS: Record<Insight['tone'], React.ComponentProps<typeof Ionicons>['name']> = {
  positive: 'trending-up-outline',
  info: 'bulb-outline',
  warning: 'time-outline',
  alert: 'alert-circle-outline',
};

export default function HomeScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mood, setMood] = useState<NemoMood>('idle');
  const [period, setPeriod] = useState<MonthlyPeriodKey>('this_month');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.finance.dashboard(period);
      setDashboard(data);
      setMood(moodForBalance(data.available, data.income.total));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Nemo could not load your month.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const firstName = user?.name?.split(' ')[0] ?? 'there';

  return (
    <Screen contentStyle={styles.content}>
      <ContentWidth>
        <View style={styles.topBar}>
          <View style={styles.identity}>
            <Avatar name={user?.name ?? 'Nemo'} size={44} />
            <View style={styles.identityCopy}>
              <Text style={styles.eyebrow}>
                {dashboard?.greeting ?? `Hello, ${firstName}`}
              </Text>
              <Text style={styles.identityName}>Your month at a glance</Text>
            </View>
          </View>
          <View style={styles.topActions}>
            <IconButton
              icon="notifications-outline"
              label="Open notifications"
              onPress={() => router.push('/notifications' as never)}
            />
            <IconButton
              icon="settings-outline"
              label="Open settings"
              onPress={() => router.push('/settings')}
            />
          </View>
        </View>

        {loading ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator color={colors.teal} />
            <Body muted>Gathering your month…</Body>
          </Card>
        ) : error ? (
          <Notice
            message={error}
            tone="alert"
            action={
              <Button label="Retry" size="sm" variant="ghost" onPress={() => void load()} fullWidth={false} />
            }
          />
        ) : dashboard ? (
          <>
            <View style={{ flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.md }}>
              {(
                [
                  { key: 'this_month', label: 'This month' },
                  { key: 'last_month', label: 'Last month' },
                ] as const
              ).map((p) => {
                const active = period === p.key;
                return (
                  <Pressable
                    key={p.key}
                    onPress={() => setPeriod(p.key)}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 7,
                      borderRadius: radius.pill,
                      borderWidth: 1,
                      borderColor: active ? colors.teal : colors.border,
                      backgroundColor: active ? colors.tealTint : 'transparent',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: active ? '700' : '600',
                        color: active ? colors.tealDeep : colors.inkMuted,
                      }}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.stageCard}>
              <View style={styles.stageGlow} />
              <View style={styles.stageCopy}>
                <Badge
                  label={dashboard.available < 0 ? 'Needs a look' : 'On track'}
                  tone={dashboard.available < 0 ? 'alert' : 'positive'}
                  icon={dashboard.available < 0 ? 'alert-circle-outline' : 'leaf-outline'}
                />
                <Text style={styles.stageHeadline}>
                  {dashboard.available < 0
                    ? `${formatMoney(Math.abs(dashboard.available))} short this month`
                    : `${formatMoney(dashboard.available)} still yours this month`}
                </Text>
                <Body muted style={styles.stageBody} numberOfLines={3}>
                  {dashboard.insights[0]?.body ?? 'Add a transaction or two and Nemo will keep this current.'}
                </Body>
              </View>
              <View style={styles.stageMascot}>
                <NemoMascot3D size={150} mood={mood} interactive onTap={() => setMood('happy')} />
              </View>
            </View>

            <View style={styles.metrics}>
              <MetricCard
                label="Income"
                value={formatMoney(dashboard.income.total)}
                badge={dashboard.badges.income}
                tone="positive"
                icon="arrow-down-circle-outline"
              />
              <MetricCard
                label="Expenses"
                value={formatMoney(dashboard.expenses.total)}
                badge={dashboard.badges.expenses}
                tone="warning"
                icon="arrow-up-circle-outline"
              />
              <MetricCard
                label="Left this month"
                value={formatMoney(dashboard.available)}
                badge="LIVE · THIS MONTH"
                tone={dashboard.available < 0 ? 'alert' : 'info'}
                icon="wallet-outline"
              />
            </View>

            <View style={styles.budgetRow}>
              <View style={styles.budgetHeader}>
                <Text style={typography.label}>Monthly budget</Text>
                <Text style={styles.budgetValue}>
                  {dashboard.budget.limit > 0
                    ? `${formatPercent(dashboard.budget.percent)} used`
                    : 'No overall budget yet'}
                </Text>
              </View>
              <View style={styles.budgetTrack}>
                <View
                  style={[
                    styles.budgetFill,
                    {
                      width: `${Math.min(100, Math.max(0, dashboard.budget.percent))}%`,
                      backgroundColor: dashboard.available < 0 ? colors.coral : colors.teal,
                    },
                  ]}
                />
              </View>
              <Text style={styles.budgetFoot}>
                {formatMoney(dashboard.budget.spent)} of{' '}
                {dashboard.budget.limit > 0 ? formatMoney(dashboard.budget.limit) : 'no limit set'}
              </Text>
            </View>

            {dashboard.insights.length > 1 ? (
              <>
                <SectionHeader
                  title="Nemo noticed"
                  subtitle="Grounded in this month's live numbers"
                  style={styles.section}
                />
                <View style={styles.insightList}>
                  {dashboard.insights.slice(0, 3).map((insight) => (
                    <Card key={insight.id} tone={TONE_MAP[insight.tone]} style={styles.insightCard}>
                      <View style={styles.insightHeader}>
                        <Ionicons
                          name={INSIGHT_ICONS[insight.tone]}
                          size={17}
                          color={colors.tealDeep}
                        />
                        <Text style={styles.insightTitle}>{insight.title}</Text>
                      </View>
                      <Text style={styles.insightBody}>{insight.body}</Text>
                    </Card>
                  ))}
                </View>
              </>
            ) : null}

            <SectionHeader title="Keep going" style={styles.section} />
            <View style={styles.quickGrid}>
              <QuickLink
                icon="wallet-outline"
                title="Money"
                body="Income, expenses and budgets"
                onPress={() => router.push('/money')}
              />
              <QuickLink
                icon="sparkles-outline"
                title="Ask Nemo"
                body="Grounded answers, real numbers"
                onPress={() => router.push('/nemo')}
              />
              <QuickLink
                icon="flag-outline"
                title="Goals"
                body="Savings targets and statements"
                onPress={() => router.push('/goals')}
              />
              <QuickLink
                icon="settings-outline"
                title="Settings"
                body="Profile, alerts and privacy"
                onPress={() => router.push('/settings')}
              />
            </View>

            <Card style={styles.footerCard}>
              <View style={styles.footerRow}>
                <View style={styles.footerCopy}>
                  <Title variant="heading">Signed in as {user?.name ?? 'you'}</Title>
                  <Body muted style={styles.footerText}>
                    Your dashboard, Money, Nemo chat, and Goals stay synced with your live API data.
                  </Body>
                </View>
                <Button
                  label="Sign out"
                  variant="danger"
                  size="sm"
                  fullWidth={false}
                  onPress={() => void signOut()}
                />
              </View>
            </Card>
          </>
        ) : null}
      </ContentWidth>
    </Screen>
  );
}

function MetricCard({
  label,
  value,
  badge,
  tone,
  icon,
}: {
  label: string;
  value: string;
  badge: string;
  tone: 'positive' | 'warning' | 'alert' | 'info';
  icon: React.ComponentProps<typeof Ionicons>['name'];
}) {
  return (
    <Card style={styles.metricCard} padded>
      <View style={styles.metricTop}>
        <View style={styles.metricIcon}>
          <Ionicons name={icon} size={17} color={colors.tealDeep} />
        </View>
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
      <Money value={value} size="title" style={styles.metricValue} />
      <Badge label={badge} tone={tone} style={styles.metricBadge} />
    </Card>
  );
}

function QuickLink({
  icon,
  title,
  body,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  body: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      onPress={onPress}
      style={({ pressed }) => [styles.quickPressable, pressed && styles.quickPressed]}
    >
      <Card style={styles.quickCard}>
        <View style={styles.quickTop}>
          <View style={styles.quickIcon}>
            <Ionicons name={icon} size={18} color={colors.tealDeep} />
          </View>
          <Ionicons name="arrow-forward" size={16} color={colors.inkFaint} />
        </View>
        <Text style={styles.quickTitle}>{title}</Text>
        <Text style={styles.quickBody}>{body}</Text>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.md },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  identityCopy: { gap: 2 },
  eyebrow: { ...typography.caption, textTransform: 'uppercase', letterSpacing: 0.8 },
  identityName: { ...typography.heading },
  topActions: { flexDirection: 'row', gap: spacing.sm },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  stageCard: {
    minHeight: 178,
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    paddingRight: 130,
    overflow: 'hidden',
    ...shadows.card,
  },
  stageGlow: {
    position: 'absolute',
    right: -40,
    top: -30,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: colors.tealTint,
  },
  stageCopy: { gap: spacing.sm },
  stageHeadline: { ...typography.title, fontSize: 20, lineHeight: 26 },
  stageBody: { ...typography.caption, lineHeight: 18 },
  stageMascot: { position: 'absolute', right: -8, bottom: -14, width: 150, alignItems: 'center' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  metricCard: { flexGrow: 1, flexBasis: 150, padding: spacing.md },
  metricTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metricIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.tealTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricLabel: { ...typography.caption, color: colors.inkMuted, fontWeight: '700' },
  metricValue: { marginTop: spacing.sm, fontSize: 22, lineHeight: 28 },
  metricBadge: { marginTop: spacing.sm },
  budgetRow: {
    marginTop: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  budgetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  budgetValue: { ...typography.caption, fontWeight: '800', color: colors.tealDeep },
  budgetTrack: {
    height: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSunken,
    marginTop: spacing.sm,
    overflow: 'hidden',
  },
  budgetFill: { height: 9, borderRadius: radius.pill },
  budgetFoot: { ...typography.caption, marginTop: spacing.sm },
  section: { marginTop: spacing.xxl },
  insightList: { gap: spacing.sm },
  insightCard: { padding: spacing.md },
  insightHeader: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  insightTitle: { ...typography.body, fontWeight: '800', flex: 1 },
  insightBody: { ...typography.caption, lineHeight: 18, marginTop: 5, color: colors.inkMuted },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  quickPressable: { flexGrow: 1, flexBasis: 150 },
  quickPressed: { opacity: 0.82 },
  quickCard: { flexGrow: 1, padding: spacing.md },
  quickTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quickIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.tealTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTitle: { ...typography.body, fontWeight: '800', marginTop: spacing.sm },
  quickBody: { ...typography.caption, marginTop: 2 },
  footerCard: { marginTop: spacing.xxl, marginBottom: spacing.lg },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
  footerCopy: { flex: 1, minWidth: 200 },
  footerText: { ...typography.caption, marginTop: 4, lineHeight: 18 },
});
