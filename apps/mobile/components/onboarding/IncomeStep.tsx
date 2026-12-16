import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AmountField, Body, ChoiceGroup, Label, SectionHeader, TextField } from '@/components/ui';
import { formatMoney } from '@/services/format';
import { monthlyIncomePreview } from '@/services/onboarding';
import { PAY_FREQUENCIES } from '@/services/types';
import type { PayFrequency } from '@/services/types';
import { colors, radius, spacing, typography } from '@/theme/tokens';

import type { StepProps } from './index';

export function IncomeStep({ draft, update, error }: StepProps) {
  const monthly = monthlyIncomePreview(draft);
  const perPeriod = draft.payFrequency.toLowerCase();

  return (
    <View>
      <AmountField
        label={`Amount per ${perPeriod}`}
        value={draft.incomeAmount}
        onChangeText={(value) => update({ incomeAmount: value })}
        placeholder="0"
        error={error?.field === 'incomeAmount' ? error.message : null}
        helper="Before tax is fine. Nemo only needs the shape of it."
      />

      <View style={styles.normalize}>
        <Ionicons name="sparkles-outline" size={16} color={colors.tealDeep} />
        <Text style={styles.normalizeText}>
          Nemo normalizes this to{' '}
          <Text style={styles.normalizeValue}>{formatMoney(monthly)} / month</Text>
        </Text>
      </View>

      <View style={styles.block}>
        <SectionHeader title="How often are you paid?" subtitle="Pick the cadence, not the exact date." />
        <ChoiceGroup
          options={PAY_FREQUENCIES.map((frequency) => ({ value: frequency, label: frequency }))}
          selected={[draft.payFrequency]}
          onToggle={(value) => update({ payFrequency: value as PayFrequency })}
          columns={3}
        />
      </View>

      <TextField
        label="Main income source"
        value={draft.incomeSource}
        onChangeText={(value) => update({ incomeSource: value })}
        placeholder="Salary"
        autoCapitalize="sentences"
        returnKeyType="next"
        helper="Where most of it comes from."
        error={error?.field === 'incomeSource' ? error.message : null}
      />

      <TextField
        label="Other income"
        value={draft.additionalIncomeSources}
        onChangeText={(value) => update({ additionalIncomeSources: value })}
        placeholder="Freelance, dividends"
        autoCapitalize="sentences"
        returnKeyType="done"
        helper="Separate each one with a comma. Leave it blank if there is nothing else."
      />

      <View style={styles.tip}>
        <Label>Why Nemo asks</Label>
        <Body muted style={styles.tipBody}>
          A monthly figure keeps every budget and forecast honest, even when the payslips never
          repeat.
        </Body>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { marginTop: spacing.xl, marginBottom: spacing.lg },
  normalize: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.tealTint,
    borderWidth: 1,
    borderColor: '#C8F2EC',
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  normalizeText: { ...typography.body, flex: 1, color: colors.tealDeep, fontWeight: '600' },
  normalizeValue: { fontWeight: '800', fontVariant: ['tabular-nums'] },
  tip: {
    marginTop: spacing.sm,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.xs,
  },
  tipBody: { fontSize: 13, lineHeight: 19 },
});
