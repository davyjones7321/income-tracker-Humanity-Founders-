import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar, Badge, Body, Card, ChoiceGroup, SectionHeader, TextField } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { AGE_RANGES, EMPLOYMENT_STATUSES } from '@/services/onboarding';
import { colors, spacing, typography } from '@/theme/tokens';

import type { StepProps } from './index';

export function PersonalStep({ draft, update, error }: StepProps) {
  const { user } = useAuth();
  const name = user?.name?.trim() || 'Your account';

  return (
    <View>
      <Card tone="positive" style={styles.accountCard}>
        <View style={styles.accountRow}>
          <Avatar name={name} size={48} />
          <View style={styles.flex}>
            <Text style={typography.heading}>{name}</Text>
            <Text style={typography.caption}>{user?.email ?? 'Signed in'}</Text>
          </View>
          <Badge label="Account" tone="neutral" icon="shield-checkmark-outline" />
        </View>
        <Body muted style={styles.accountNote}>
          Your name comes from your account. The rest is yours to shape.
        </Body>
      </Card>

      <View style={styles.block}>
        <SectionHeader title="Age range" subtitle="So Nemo pitches its guidance at the right stage." />
        <ChoiceGroup
          options={AGE_RANGES.map((range) => ({ value: range, label: range }))}
          selected={draft.ageRange ? [draft.ageRange] : []}
          onToggle={(value) => update({ ageRange: value })}
          columns={3}
          error={error?.field === 'ageRange' ? error.message : null}
        />
      </View>

      <View style={styles.block}>
        <SectionHeader title="Employment" subtitle="Pick the one that fits best today." />
        <ChoiceGroup
          options={EMPLOYMENT_STATUSES.map((status) => ({ value: status, label: status }))}
          selected={draft.employmentStatus ? [draft.employmentStatus] : []}
          onToggle={(value) => update({ employmentStatus: value })}
          columns={2}
          error={error?.field === 'employmentStatus' ? error.message : null}
        />
      </View>

      <TextField
        label="Occupation"
        value={draft.occupation}
        onChangeText={(value) => update({ occupation: value })}
        placeholder="Product designer"
        autoCapitalize="words"
        returnKeyType="done"
        helper="Optional, but it makes Nemo sound less like a spreadsheet."
        error={error?.field === 'occupation' ? error.message : null}
      />

      <View style={styles.footnote}>
        <Ionicons name="lock-closed-outline" size={14} color={colors.inkFaint} />
        <Text style={styles.footnoteText}>Only you and Nemo see this.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  accountCard: { marginBottom: spacing.xxl },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  accountNote: { marginTop: spacing.md, fontSize: 13, lineHeight: 19 },
  block: { marginBottom: spacing.xxl },
  footnote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.xs,
  },
  footnoteText: { ...typography.caption, color: colors.inkFaint },
});
