import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import {
  Avatar,
  Badge,
  Body,
  Button,
  Card,
  ContentWidth,
  IconButton,
  Notice,
  Screen,
  SectionHeader,
  Title,
  ToggleRow,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { api, API_BASE_URL, ApiError } from '@/services/api';
import { formatMoney } from '@/services/format';
import type { NotificationPrefs } from '@/services/types';
import { colors, spacing, typography } from '@/theme/tokens';

const PREF_COPY: { key: keyof NotificationPrefs; title: string; description: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  {
    key: 'budgetReminders',
    title: 'Budget reminders',
    description: 'A nudge when the month is running hot.',
    icon: 'pie-chart-outline',
  },
  {
    key: 'goalReminders',
    title: 'Goal reminders',
    description: 'Keep the savings pace visible.',
    icon: 'flag-outline',
  },
  {
    key: 'spendingAlerts',
    title: 'Spending alerts',
    description: 'Heads-up at 80% and 100% of a category.',
    icon: 'notifications-outline',
  },
  {
    key: 'monthlySummary',
    title: 'Monthly summary',
    description: 'One calm recap when the month closes.',
    icon: 'calendar-outline',
  },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<keyof NotificationPrefs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPrefs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.notifications.prefs.get();
      setPrefs(response.prefs);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Nemo could not load notification preferences.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPrefs();
  }, [loadPrefs]);

  const updatePref = async (key: keyof NotificationPrefs, value: boolean) => {
    if (!prefs) return;
    const previous = prefs;
    setPrefs({ ...prefs, [key]: value });
    setSavingKey(key);
    setError(null);
    setNotice(null);
    try {
      const response = await api.notifications.prefs.update({ [key]: value });
      setPrefs(response.prefs);
      setNotice('Preference saved.');
    } catch (caught) {
      setPrefs(previous);
      setError(caught instanceof ApiError ? caught.message : 'That preference did not save.');
    } finally {
      setSavingKey(null);
    }
  };

  const profile = user?.profile;

  return (
    <Screen contentStyle={styles.content}>
      <ContentWidth>
        <View style={styles.topBar}>
          <View style={styles.topTitle}>
            <Text style={styles.eyebrow}>Settings</Text>
            <Title variant="title">Your account</Title>
          </View>
          <IconButton icon="close" label="Close settings" onPress={() => router.back()} />
        </View>

        <Card style={styles.accountCard}>
          <Avatar name={user?.name ?? 'Nemo'} size={52} />
          <View style={styles.accountCopy}>
            <Text style={styles.accountName}>{user?.name ?? 'Your profile'}</Text>
            <Text style={styles.accountEmail}>{user?.email ?? 'Not signed in'}</Text>
            <View style={styles.accountBadges}>
              <Badge
                label={user?.onboardingCompleted ? 'Onboarding complete' : 'Onboarding in progress'}
                tone={user?.onboardingCompleted ? 'positive' : 'warning'}
                icon={user?.onboardingCompleted ? 'checkmark-circle-outline' : 'time-outline'}
              />
            </View>
          </View>
        </Card>

        {profile ? (
          <>
            <SectionHeader title="Your numbers" subtitle="Saved during onboarding" style={styles.section} />
            <View style={styles.snapshotGrid}>
              <Snapshot label="Monthly income" value={formatMoney(profile.monthlyIncome)} />
              <Snapshot label="Savings" value={formatMoney(profile.currentSavings)} />
              <Snapshot label="Debt" value={formatMoney(profile.existingDebt)} />
              <Snapshot
                label="Debt repayment"
                value={`${formatMoney(profile.monthlyDebtRepayment)} / mo`}
              />
            </View>
            <Card style={styles.profileMeta}>
              <Detail icon="briefcase-outline" label="Employment" value={profile.employmentStatus ?? 'Not set'} />
              <Detail icon="person-outline" label="Occupation" value={profile.occupation || 'Not set'} />
              <Detail icon="calendar-outline" label="Age range" value={profile.ageRange ?? 'Not set'} />
              <Detail
                icon="cash-outline"
                label="Pay frequency"
                value={profile.payFrequency}
                last
              />
            </Card>
          </>
        ) : null}

        <SectionHeader
          title="Notifications"
          subtitle="Preferences are stored on your profile"
          style={styles.section}
          action={savingKey ? <ActivityIndicator size="small" color={colors.teal} /> : undefined}
        />
        {error ? <Notice message={error} tone="alert" style={styles.notice} /> : null}
        {notice ? <Notice message={notice} tone="positive" style={styles.notice} /> : null}
        {loading ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator color={colors.teal} />
            <Body muted>Loading preferences…</Body>
          </Card>
        ) : prefs ? (
          <Card style={styles.prefsCard}>
            {PREF_COPY.map((item) => (
              <ToggleRow
                key={item.key}
                title={item.title}
                description={item.description}
                icon={item.icon}
                value={prefs[item.key]}
                onValueChange={(value) => void updatePref(item.key, value)}
              />
            ))}
          </Card>
        ) : (
          <Button label="Retry preferences" variant="secondary" onPress={() => void loadPrefs()} />
        )}

        <SectionHeader title="Privacy and session" style={styles.section} />
        <Card style={styles.aboutCard}>
          <View style={styles.aboutRow}>
            <Ionicons name="shield-checkmark-outline" size={18} color={colors.tealDeep} />
            <Text style={styles.aboutText}>
              Nemo stores your inputs and chat context on your own API. No bank credentials are
              collected, and statements are parsed only to build transactions you review.
            </Text>
          </View>
          <View style={styles.aboutDivider} />
          <View style={styles.aboutRow}>
            <Ionicons name="server-outline" size={18} color={colors.inkMuted} />
            <Text style={styles.aboutText}>API: {API_BASE_URL}</Text>
          </View>
          <View style={styles.aboutRow}>
            <Ionicons name="information-circle-outline" size={18} color={colors.inkMuted} />
            <Text style={styles.aboutText}>Nemo AI · v1.0.0</Text>
          </View>
        </Card>

        <Button
          label="Sign out"
          variant="danger"
          icon="log-out-outline"
          onPress={() => void signOut()}
          style={styles.signOut}
        />
        <Text style={styles.footnote}>
          Signing out clears the stored JWT on this device. Your data stays on the API.
        </Text>
      </ContentWidth>
    </Screen>
  );
}

function Snapshot({ label, value }: { label: string; value: string }) {
  return (
    <Card style={styles.snapshot}>
      <Text style={styles.snapshotLabel}>{label}</Text>
      <Text style={styles.snapshotValue}>{value}</Text>
    </Card>
  );
}

function Detail({
  icon,
  label,
  value,
  last = false,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.detailRow, !last && styles.detailBorder]}>
      <Ionicons name={icon} size={16} color={colors.inkFaint} />
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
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
  topTitle: { gap: 2 },
  eyebrow: { ...typography.caption, textTransform: 'uppercase', letterSpacing: 0.9 },
  accountCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  accountCopy: { flex: 1 },
  accountName: { ...typography.heading, fontSize: 19 },
  accountEmail: { ...typography.caption, marginTop: 1 },
  accountBadges: { flexDirection: 'row', marginTop: spacing.sm },
  section: { marginTop: spacing.xxl },
  snapshotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  snapshot: { flexGrow: 1, flexBasis: 140, padding: spacing.md },
  snapshotLabel: { ...typography.caption, fontWeight: '700' },
  snapshotValue: {
    ...typography.heading,
    fontSize: 17,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  profileMeta: { marginTop: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  detailBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  detailLabel: { ...typography.caption, flex: 1 },
  detailValue: { ...typography.body, fontSize: 14, fontWeight: '700', maxWidth: '55%', textAlign: 'right' },
  notice: { marginBottom: spacing.sm },
  loadingCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  prefsCard: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  aboutCard: { padding: spacing.lg, gap: spacing.md },
  aboutRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  aboutText: { ...typography.caption, flex: 1, lineHeight: 18 },
  aboutDivider: { height: 1, backgroundColor: colors.border },
  signOut: { marginTop: spacing.xxl },
  footnote: { ...typography.caption, textAlign: 'center', marginTop: spacing.md, marginBottom: spacing.lg },
});
