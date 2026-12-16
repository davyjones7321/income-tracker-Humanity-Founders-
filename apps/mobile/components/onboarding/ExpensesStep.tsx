import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { AmountField, Badge, Body, Card, Money, Notice } from '@/components/ui';
import type { IoniconName } from '@/components/ui';
import { formatMoney, parseAmount } from '@/services/format';
import { expenseTotal } from '@/services/onboarding';
import { EXPENSE_CATEGORIES } from '@/services/types';
import type { ExpenseCategory } from '@/services/types';
import { colors, radius, spacing, typography } from '@/theme/tokens';

import type { StepProps } from './index';

const CATEGORY_META: Record<ExpenseCategory, { icon: IoniconName; hint: string }> = {
  Housing: { icon: 'home-outline', hint: 'Rent or mortgage' },
  Groceries: { icon: 'basket-outline', hint: 'Food and household' },
  Transportation: { icon: 'car-outline', hint: 'Fuel, transit, rides' },
  Utilities: { icon: 'flash-outline', hint: 'Power, water, internet' },
  Shopping: { icon: 'bag-handle-outline', hint: 'Clothes and things' },
  Entertainment: { icon: 'film-outline', hint: 'Dining and nights out' },
  Subscriptions: { icon: 'repeat-outline', hint: 'Streaming and memberships' },
  Healthcare: { icon: 'medkit-outline', hint: 'Medical and insurance' },
  Other: { icon: 'ellipsis-horizontal-circle-outline', hint: 'Everything else' },
};

const isInvalid = (value: string): boolean => value.trim() !== '' && !Number.isFinite(parseAmount(value));

const filledCount = (expenses: Record<ExpenseCategory, string>): number =>
  EXPENSE_CATEGORIES.filter((category) => (expenses[category] ?? '').trim() !== '').length;

export function ExpensesStep({ draft, update, error }: StepProps) {
  const { width } = useWindowDimensions();
  const twoColumns = width >= 720;
  const total = expenseTotal(draft);
  const filled = filledCount(draft.expenses);

  const invalidCategory =
    error?.field &&
    EXPENSE_CATEGORIES.includes(error.field as ExpenseCategory) &&
    isInvalid(draft.expenses[error.field as ExpenseCategory])
      ? (error.field as ExpenseCategory)
      : null;

  const fieldError = (category: ExpenseCategory): string | null =>
    error && invalidCategory === category ? error.message : null;

  const generalError = error && !invalidCategory ? error.message : null;

  return (
    <View>
      <Card padded={false} style={styles.card}>
        <View style={[styles.grid, twoColumns && styles.gridWide]}>
          {EXPENSE_CATEGORIES.map((category, index) => {
            const meta = CATEGORY_META[category];
            const message = fieldError(category);
            return (
              <View
                key={category}
                style={[
                  twoColumns ? styles.cellWide : styles.cellRow,
                  !twoColumns && index > 0 && styles.cellDivided,
                  twoColumns && styles.cellWideBox,
                ]}
              >
                <View style={[styles.cellHead, twoColumns && styles.cellHeadStacked]}>
                  <View style={styles.iconBubble}>
                    <Ionicons name={meta.icon} size={16} color={colors.amber} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.cellName}>{category}</Text>
                    {twoColumns ? <Text style={styles.cellHint}>{meta.hint}</Text> : null}
                  </View>
                </View>
                <AmountField
                  label=""
                  value={draft.expenses[category]}
                  onChangeText={(value) =>
                    update({ expenses: { ...draft.expenses, [category]: value } })
                  }
                  placeholder="0"
                  error={message}
                  containerStyle={twoColumns ? styles.cellAmountWide : styles.cellAmountRow}
                />
              </View>
            );
          })}
        </View>
      </Card>

      <Card tone="warning" style={styles.total}>
        <View style={styles.totalRow}>
          <View style={styles.flex}>
            <Text style={styles.totalLabel}>Monthly total</Text>
            <Money value={formatMoney(total)} />
            <Text style={styles.totalMeta}>
              {filled === 0
                ? 'Nothing added yet'
                : `${filled} ${filled === 1 ? 'category' : 'categories'} filled in`}
            </Text>
          </View>
          <Badge label="Estimate" tone="warning" icon="create-outline" />
        </View>
      </Card>

      {generalError ? <Notice tone="alert" message={generalError} style={styles.notice} /> : null}

      <Body muted style={styles.hint}>
        Rough numbers are perfect here. A statement later sharpens every category.
      </Body>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { marginBottom: spacing.lg },
  grid: { paddingHorizontal: spacing.md },
  gridWide: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  cellRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 68,
  },
  cellDivided: { borderTopWidth: 1, borderTopColor: colors.border },
  cellWide: {
    width: '48%',
    flexGrow: 1,
  },
  cellWideBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  cellHead: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cellHeadStacked: { flex: 0, alignItems: 'flex-start' },
  iconBubble: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.amberTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellName: { ...typography.body, fontWeight: '700' },
  cellHint: { ...typography.caption, marginTop: 1 },
  cellAmountRow: { width: 128, marginBottom: 0 },
  cellAmountWide: { marginBottom: 0 },
  total: { marginBottom: spacing.md },
  totalRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  totalLabel: {
    ...typography.label,
    fontSize: 11,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  totalMeta: { ...typography.caption, marginTop: 2 },
  notice: { marginTop: spacing.xs },
  hint: { fontSize: 13, lineHeight: 19, marginTop: spacing.xs },
});
