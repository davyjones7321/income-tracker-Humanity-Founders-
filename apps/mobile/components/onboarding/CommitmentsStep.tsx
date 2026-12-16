import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AmountField, Card, Body, SectionHeader } from '@/components/ui';
import { formatMoney, parseAmount } from '@/services/format';
import { colors, spacing, typography } from '@/theme/tokens';

import type { StepProps } from './index';

const amountOf = (value: string): number => {
  const parsed = parseAmount(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

export function CommitmentsStep({ draft, update, error }: StepProps) {
  const savings = amountOf(draft.currentSavings);
  const debt = amountOf(draft.existingDebt);
  const repayment = amountOf(draft.monthlyDebtRepayment);

  return (
    <View>
      <AmountField
        label="Current savings"
        value={draft.currentSavings}
        onChangeText={(value) => update({ currentSavings: value })}
        placeholder="0"
        helper="What you could reach for today, across every account."
        error={error?.field === 'currentSavings' ? error.message : null}
      />

      <AmountField
        label="Existing debt"
        value={draft.existingDebt}
        onChangeText={(value) => update({ existingDebt: value })}
        placeholder="0"
        helper="Cards, loans and anything else you still owe in total."
        error={error?.field === 'existingDebt' ? error.message : null}
      />

      <AmountField
        label="Monthly debt repayment"
        value={draft.monthlyDebtRepayment}
        onChangeText={(value) => update({ monthlyDebtRepayment: value })}
        placeholder="0"
        helper="What leaves your account toward debt each month."
        error={error?.field === 'monthlyDebtRepayment' ? error.message : null}
      />

      <SectionHeader title="Where that leaves you" subtitle="A quiet snapshot while you type." style={styles.heading} />

      <Card style={styles.summary}>
        <View style={styles.summaryRow}>
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Saved</Text>
            <Text style={[styles.statValue, { color: colors.tealDeep }]}>{formatMoney(savings)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Owed</Text>
            <Text style={[styles.statValue, { color: colors.coral }]}>{formatMoney(debt)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Per month</Text>
            <Text style={styles.statValue}>{formatMoney(repayment)}</Text>
          </View>
        </View>
      </Card>

      <Body muted style={styles.hint}>
        Blank fields are fine. Nemo reads an empty box as zero and never guesses.
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: spacing.sm },
  summary: { marginBottom: spacing.md },
  summaryRow: { flexDirection: 'row', alignItems: 'stretch' },
  stat: { flex: 1, gap: 4 },
  statLabel: {
    ...typography.caption,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  statValue: {
    ...typography.mono,
    fontSize: 17,
    lineHeight: 24,
  },
  divider: { width: 1, backgroundColor: colors.border, marginHorizontal: spacing.md },
  hint: { fontSize: 13, lineHeight: 19 },
});
