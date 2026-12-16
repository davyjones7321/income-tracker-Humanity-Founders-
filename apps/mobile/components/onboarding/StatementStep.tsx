import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  Badge,
  Body,
  Button,
  Card,
  Notice,
  SectionHeader,
  TextField,
  Divider,
} from '@/components/ui';
import { api, ApiError } from '@/services/api';
import { formatDate, formatMoney, parseAmount } from '@/services/format';
import { EXPENSE_CATEGORIES } from '@/services/types';
import type {
  ReviewTransactionInput,
  Statement,
  StatementListItem,
  TransactionCategory,
  TransactionType,
} from '@/services/types';
import { colors, radius, spacing, toneStyles, typography } from '@/theme/tokens';

import type { StepProps } from './index';

const MAX_BYTES = 10 * 1024 * 1024;
const PROCESSING_DELAY = 1200;

type Phase = 'idle' | 'uploading' | 'processing' | 'extracted' | 'failed' | 'confirmed';

interface ReviewRow {
  key: string;
  include: boolean;
  type: TransactionType;
  category: TransactionCategory;
  amount: string;
  description: string;
  date: string;
}

const formatFileSize = (bytes: number): string => {
  if (!bytes) return 'PDF';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const amountText = (value: number): string => String(Math.round((Number.isFinite(value) ? value : 0) * 100) / 100);

const rowsFromStatement = (statement: Statement): ReviewRow[] =>
  (statement.summary?.transactions ?? []).map((transaction, index) => ({
    key: `${statement.id}-${index}`,
    include: true,
    type: transaction.type,
    category: transaction.category,
    amount: amountText(transaction.amount),
    description: transaction.description,
    date: transaction.date,
  }));

const nextCategory = (category: TransactionCategory): TransactionCategory => {
  if (category === 'Income') return 'Other';
  const index = EXPENSE_CATEGORIES.indexOf(category as (typeof EXPENSE_CATEGORIES)[number]);
  return EXPENSE_CATEGORIES[(index + 1) % EXPENSE_CATEGORIES.length] ?? 'Other';
};

const statusTone = (status: StatementListItem['status']) => {
  switch (status) {
    case 'confirmed':
      return 'positive' as const;
    case 'extracted':
      return 'info' as const;
    case 'processing':
      return 'warning' as const;
    default:
      return 'alert' as const;
  }
};

const statusLabel = (status: StatementListItem['status']): string => {
  switch (status) {
    case 'confirmed':
      return 'Added';
    case 'extracted':
      return 'Ready';
    case 'processing':
      return 'Reading';
    default:
      return 'Failed';
  }
};

const periodLabel = (statement: Statement): string => {
  const period = statement.summary?.period;
  if (!period?.start && !period?.end) return 'No dates detected';
  return `${formatDate(period.start)} – ${formatDate(period.end)}`;
};

export function StatementStep({ onSkip }: StepProps) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [statement, setStatement] = useState<Statement | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<{ inserted: number; skipped: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [recent, setRecent] = useState<StatementListItem[]>([]);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const refreshRecent = useCallback(async () => {
    try {
      const response = await api.statements.list();
      if (mountedRef.current) setRecent(response.statements);
    } catch {
      // The recent list is a convenience, never a blocker.
    }
  }, []);

  useEffect(() => {
    void refreshRecent();
  }, [refreshRecent]);

  const handleStatement = useCallback((next: Statement) => {
    if (next.status === 'failed') {
      setPhase('failed');
      setErrorMessage(next.errorMessage ?? 'Nemo could not read that statement. Try another export.');
      return;
    }
    if (next.status === 'extracted') {
      setStatement(next);
      setRows(rowsFromStatement(next));
      setPhase('extracted');
      return;
    }
    setPhase('failed');
    setErrorMessage('Nemo is still reading that statement. Give it a moment, then try again.');
  }, []);

  const pick = useCallback(async () => {
    setErrorMessage(null);
    setResult(null);

    let picked: DocumentPicker.DocumentPickerResult;
    try {
      picked = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
    } catch {
      setErrorMessage('The file picker did not open. Try again.');
      return;
    }

    if (picked.canceled) return;
    const asset = picked.assets?.[0];
    if (!asset) return;

    const name = asset.name || 'statement.pdf';
    if (!/\.pdf$/i.test(name)) {
      setErrorMessage('That file is not a PDF. Pick a PDF bank statement.');
      return;
    }

    const size = asset.size ?? asset.file?.size ?? 0;
    if (size > MAX_BYTES) {
      setErrorMessage(`That file is ${formatFileSize(size)}. The limit is 10 MB.`);
      return;
    }

    setFile({ name, size });
    setStatement(null);
    setRows([]);
    setPhase('uploading');

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setPhase((current) => (current === 'uploading' ? 'processing' : current));
      }
    }, PROCESSING_DELAY);

    try {
      const response = await api.statements.upload({
        uri: asset.uri,
        name,
        mimeType: asset.mimeType ?? 'application/pdf',
        file: asset.file ?? null,
      });
      if (!mountedRef.current) return;
      handleStatement(response.statement);
    } catch (caught) {
      if (!mountedRef.current) return;
      setPhase('failed');
      setErrorMessage(
        caught instanceof ApiError
          ? caught.message
          : 'Nemo could not upload that statement. Check your connection and try again.',
      );
    } finally {
      if (timerRef.current) clearTimeout(timerRef.current);
      void refreshRecent();
    }
  }, [handleStatement, refreshRecent]);

  const reset = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setPhase('idle');
    setStatement(null);
    setRows([]);
    setFile(null);
    setErrorMessage(null);
    setResult(null);
  }, []);

  const patchRow = useCallback((key: string, patch: Partial<ReviewRow>) => {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }, []);

  const toggleType = useCallback((row: ReviewRow) => {
    const type: TransactionType = row.type === 'income' ? 'expense' : 'income';
    patchRow(row.key, {
      type,
      category: type === 'income' ? 'Income' : row.category === 'Income' ? 'Other' : row.category,
    });
  }, [patchRow]);

  const removeRow = useCallback((key: string) => {
    setRows((current) => current.filter((row) => row.key !== key));
  }, []);

  const selected = rows.filter(
    (row) => row.include && Number.isFinite(parseAmount(row.amount)) && parseAmount(row.amount) > 0,
  );

  const confirm = useCallback(async () => {
    if (!statement) return;
    const payload: ReviewTransactionInput[] = selected.map((row) => ({
      type: row.type,
      category: row.type === 'income' ? 'Income' : row.category,
      amount: parseAmount(row.amount),
      description: row.description.trim() || 'Imported transaction',
      date: row.date,
    }));
    if (payload.length === 0) return;

    setConfirming(true);
    setErrorMessage(null);
    try {
      const response = await api.statements.confirm(statement.id, payload);
      if (!mountedRef.current) return;
      setStatement(response.statement);
      setResult({ inserted: response.inserted, skipped: response.skipped });
      setPhase('confirmed');
      void refreshRecent();
    } catch (caught) {
      if (!mountedRef.current) return;
      setErrorMessage(
        caught instanceof ApiError ? caught.message : 'Nemo could not add those transactions.',
      );
    } finally {
      if (mountedRef.current) setConfirming(false);
    }
  }, [refreshRecent, selected, statement]);

  const summary = statement?.summary;
  const busy = phase === 'uploading' || phase === 'processing';

  return (
    <View>
      <Body muted style={styles.intro}>
        Optional. A PDF statement gives Nemo real numbers instead of estimates, and nothing lands in
        your history until you confirm it.
      </Body>

      {phase === 'idle' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose a PDF bank statement"
          onPress={pick}
          style={({ pressed }) => [styles.dropzone, pressed && styles.dropzonePressed]}
        >
          <View style={styles.dropIcon}>
            <Ionicons name="cloud-upload-outline" size={24} color={colors.tealDeep} />
          </View>
          <Text style={styles.dropTitle}>Choose a PDF</Text>
          <Text style={styles.dropHint}>Up to 10 MB. Most banks export one from the statements tab.</Text>
        </Pressable>
      ) : null}

      {file && phase !== 'idle' ? (
        <View style={styles.fileRow}>
          <View style={styles.fileIcon}>
            <Ionicons name="document-text-outline" size={18} color={colors.inkMuted} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.fileName} numberOfLines={1}>
              {file.name}
            </Text>
            <Text style={styles.fileMeta}>{formatFileSize(file.size)}</Text>
          </View>
          {busy ? <ActivityIndicator size="small" color={colors.teal} /> : null}
          {phase === 'extracted' || phase === 'confirmed' || phase === 'failed' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remove this file and choose another"
              onPress={reset}
              hitSlop={8}
              style={styles.fileRemove}
            >
              <Ionicons name="close" size={16} color={colors.inkMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {busy ? (
        <Card tone="positive" style={styles.stateCard}>
          <View style={styles.stateRow}>
            <ActivityIndicator size="small" color={colors.tealDeep} />
            <View style={styles.flex}>
              <Text style={styles.stateTitle}>
                {phase === 'uploading' ? 'Uploading your statement' : 'Reading your statement'}
              </Text>
              <Text style={styles.stateBody}>
                {phase === 'uploading'
                  ? 'Sending the file securely.'
                  : 'Nemo is sorting income from spending. This usually takes a few seconds.'}
              </Text>
            </View>
          </View>
        </Card>
      ) : null}

      {errorMessage && phase !== 'extracted' && phase !== 'confirmed' ? (
        <Notice
          tone="alert"
          message={errorMessage}
          style={styles.notice}
          action={
            <Pressable accessibilityRole="button" onPress={reset} hitSlop={8}>
              <Text style={styles.noticeAction}>Try again</Text>
            </Pressable>
          }
        />
      ) : null}

      {phase === 'extracted' && statement && summary ? (
        <View>
          <Card tone="positive" style={styles.summaryCard}>
            <View style={styles.summaryHead}>
              <View style={styles.flex}>
                <Text style={styles.summaryName} numberOfLines={1}>
                  {summary.filename}
                </Text>
                <Text style={styles.summaryPeriod}>{periodLabel(statement)}</Text>
              </View>
              <Badge label="Extracted" tone="positive" icon="checkmark-circle-outline" />
            </View>

            <View style={styles.summaryStats}>
              <View style={styles.stat}>
                <Text style={styles.statLabel}>Income</Text>
                <Text style={[styles.statValue, { color: colors.tealDeep }]}>
                  {formatMoney(summary.totals.income)}
                </Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.statLabel}>Spending</Text>
                <Text style={[styles.statValue, { color: colors.amber }]}>
                  {formatMoney(summary.totals.expenses)}
                </Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.statLabel}>Rows</Text>
                <Text style={styles.statValue}>{summary.totals.count}</Text>
              </View>
            </View>
          </Card>

          {summary.warnings.length > 0 ? (
            <Notice
              tone="warning"
              message={summary.warnings.join(' ')}
              style={styles.notice}
            />
          ) : null}

          <SectionHeader
            title="Review before adding"
            subtitle="Uncheck anything that should not land in your history."
            action={<Badge label={`${selected.length} of ${rows.length}`} tone="neutral" />}
            style={styles.reviewHead}
          />

          <Card padded={false} style={styles.reviewCard}>
            {rows.length === 0 ? (
              <View style={styles.reviewEmpty}>
                <Body muted>No transactions were found in that file.</Body>
              </View>
            ) : (
              rows.map((row, index) => (
                <View key={row.key} style={[styles.reviewRow, index > 0 && styles.reviewRowDivided]}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: row.include }}
                    accessibilityLabel={`Include ${row.description || 'transaction'}`}
                    onPress={() => patchRow(row.key, { include: !row.include })}
                    hitSlop={6}
                    style={[styles.check, row.include && styles.checkOn]}
                  >
                    {row.include ? (
                      <Ionicons name="checkmark" size={13} color={colors.white} />
                    ) : null}
                  </Pressable>

                  <View style={styles.reviewBody}>
                    <View style={styles.reviewPills}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Type ${row.type}. Tap to switch.`}
                        onPress={() => toggleType(row)}
                        style={[
                          styles.pill,
                          row.type === 'income' ? styles.pillIncome : styles.pillExpense,
                        ]}
                      >
                        <Text
                          style={[
                            styles.pillText,
                            {
                              color:
                                row.type === 'income'
                                  ? toneStyles.positive.fg
                                  : toneStyles.warning.fg,
                            },
                          ]}
                        >
                          {row.type === 'income' ? 'Income' : 'Expense'}
                        </Text>
                      </Pressable>

                      {row.type === 'expense' ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Category ${row.category}. Tap to change.`}
                          onPress={() => patchRow(row.key, { category: nextCategory(row.category) })}
                          style={[styles.pill, styles.pillCategory]}
                        >
                          <Text style={[styles.pillText, { color: colors.inkMuted }]}>
                            {row.category}
                          </Text>
                          <Ionicons name="sync-outline" size={11} color={colors.inkFaint} />
                        </Pressable>
                      ) : null}

                      <View style={styles.flex} />

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${row.description || 'transaction'}`}
                        onPress={() => removeRow(row.key)}
                        hitSlop={8}
                        style={styles.remove}
                      >
                        <Ionicons name="trash-outline" size={15} color={colors.coral} />
                      </Pressable>
                    </View>

                    <TextField
                      value={row.description}
                      onChangeText={(value) => patchRow(row.key, { description: value })}
                      placeholder="Description"
                      containerStyle={styles.descField}
                      inputStyle={styles.descInput}
                      accessibilityLabel="Transaction description"
                    />

                    <View style={styles.rowFoot}>
                      <Text style={styles.rowDate}>{formatDate(row.date)}</Text>
                      <View style={styles.amountShell}>
                        <Text style={styles.amountPrefix}>$</Text>
                        <TextInput
                          value={row.amount}
                          onChangeText={(value) =>
                            patchRow(row.key, { amount: value.replace(/[^0-9.,]/g, '') })
                          }
                          keyboardType="decimal-pad"
                          inputMode="decimal"
                          placeholder="0"
                          placeholderTextColor={colors.inkFaint}
                          accessibilityLabel="Transaction amount"
                          style={styles.amountInput}
                        />
                      </View>
                    </View>
                  </View>
                </View>
              ))
            )}
          </Card>

          {errorMessage ? <Notice tone="alert" message={errorMessage} style={styles.notice} /> : null}

          <Button
            label={
              selected.length === 0
                ? 'Select at least one row'
                : `Confirm and add ${selected.length} ${
                    selected.length === 1 ? 'transaction' : 'transactions'
                  }`
            }
            icon="checkmark"
            onPress={confirm}
            loading={confirming}
            disabled={selected.length === 0}
            style={styles.confirmButton}
          />
          <Button label="Upload a different file" variant="ghost" onPress={reset} size="sm" />
        </View>
      ) : null}

      {phase === 'confirmed' && result ? (
        <View>
          <Card tone="positive" style={styles.summaryCard}>
            <View style={styles.stateRow}>
              <View style={styles.doneIcon}>
                <Ionicons name="checkmark" size={18} color={colors.white} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.stateTitle}>
                  {result.inserted === 0
                    ? 'Those transactions were already there'
                    : `Added ${result.inserted} ${
                        result.inserted === 1 ? 'transaction' : 'transactions'
                      }`}
                </Text>
                <Text style={styles.stateBody}>
                  {result.skipped > 0
                    ? `${result.skipped} ${
                        result.skipped === 1 ? 'row was' : 'rows were'
                      } skipped as a duplicate.`
                    : 'Your dashboard picked them up right away.'}
                </Text>
              </View>
            </View>
          </Card>

          {summary ? (
            <View style={styles.finalStats}>
              <Text style={styles.finalStat}>
                {formatMoney(summary.totals.income)} in
              </Text>
              <Text style={styles.finalDot}>·</Text>
              <Text style={styles.finalStat}>
                {formatMoney(summary.totals.expenses)} out
              </Text>
              <Text style={styles.finalDot}>·</Text>
              <Text style={styles.finalStat}>{summary.totals.count} rows read</Text>
            </View>
          ) : null}

          <Button
            label="Upload another statement"
            variant="secondary"
            icon="cloud-upload-outline"
            iconPosition="left"
            onPress={reset}
            style={styles.confirmButton}
          />
        </View>
      ) : null}

      {recent.length > 0 && phase !== 'extracted' ? (
        <View style={styles.recent}>
          <SectionHeader title="Recent statements" subtitle="Kept here so you can check them later." />
          {recent.slice(0, 4).map((item) => (
            <View key={item.id} style={styles.recentRow}>
              <Ionicons name="document-text-outline" size={16} color={colors.inkFaint} />
              <View style={styles.flex}>
                <Text style={styles.recentName} numberOfLines={1}>
                  {item.filename}
                </Text>
                <Text style={styles.recentMeta}>
                  {formatDate(item.createdAt)}
                  {item.transactionCount > 0 ? ` · ${item.transactionCount} transactions` : ''}
                </Text>
              </View>
              <Badge label={statusLabel(item.status)} tone={statusTone(item.status)} />
            </View>
          ))}
        </View>
      ) : null}

      <Divider />

      <Button
        label="Skip for now"
        variant="ghost"
        icon="arrow-forward"
        onPress={() => onSkip?.()}
        disabled={busy}
      />
      <Text style={styles.skipHint}>
        You can add a bank statement any time from the Goals tab.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { marginBottom: spacing.lg, fontSize: 14, lineHeight: 20 },
  dropzone: {
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.lg,
  },
  dropzonePressed: { backgroundColor: colors.tealTint, borderColor: colors.tealSoft },
  dropIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.tealTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  dropTitle: { ...typography.heading },
  dropHint: { ...typography.caption, textAlign: 'center', maxWidth: 280 },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
  },
  fileIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileName: { ...typography.body, fontWeight: '700' },
  fileMeta: { ...typography.caption, marginTop: 1 },
  fileRemove: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSunken,
  },
  stateCard: { marginBottom: spacing.md },
  stateRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  stateTitle: { ...typography.body, fontWeight: '700' },
  stateBody: { ...typography.caption, marginTop: 2, lineHeight: 18 },
  doneIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notice: { marginBottom: spacing.md },
  noticeAction: { ...typography.caption, color: toneStyles.alert.fg, fontWeight: '800' },
  summaryCard: { marginBottom: spacing.md },
  summaryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  summaryName: { ...typography.body, fontWeight: '700' },
  summaryPeriod: { ...typography.caption, marginTop: 1 },
  summaryStats: { flexDirection: 'row', alignItems: 'stretch' },
  stat: { flex: 1, gap: 2 },
  statLabel: {
    ...typography.caption,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  statValue: { ...typography.mono, fontSize: 17, lineHeight: 23 },
  statDivider: { width: 1, backgroundColor: colors.border, marginHorizontal: spacing.md },
  reviewHead: { marginTop: spacing.sm },
  reviewCard: { marginBottom: spacing.md },
  reviewEmpty: { padding: spacing.lg },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  reviewRowDivided: { borderTopWidth: 1, borderTopColor: colors.border },
  check: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkOn: { backgroundColor: colors.teal, borderColor: colors.teal },
  reviewBody: { flex: 1, gap: spacing.sm },
  reviewPills: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillIncome: { backgroundColor: toneStyles.positive.bg, borderColor: toneStyles.positive.border },
  pillExpense: { backgroundColor: toneStyles.warning.bg, borderColor: toneStyles.warning.border },
  pillCategory: { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
  pillText: { fontFamily: typography.caption.fontFamily, fontSize: 11, fontWeight: '800' },
  remove: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  descField: { marginBottom: 0 },
  descInput: { fontSize: 14, fontWeight: '600' },
  rowFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  rowDate: { ...typography.caption },
  amountShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xs,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    minWidth: 96,
  },
  amountPrefix: { ...typography.caption, color: colors.inkFaint, fontWeight: '800' },
  amountInput: {
    flex: 1,
    fontFamily: typography.mono.fontFamily,
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    color: colors.ink,
    paddingVertical: 7,
    textAlign: 'right',
  },
  confirmButton: { marginBottom: spacing.sm },
  finalStats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
    marginBottom: spacing.lg,
  },
  finalStat: { ...typography.caption, color: colors.inkMuted },
  finalDot: { ...typography.caption, color: colors.inkFaint },
  recent: { marginTop: spacing.lg },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  recentName: { ...typography.caption, color: colors.ink, fontWeight: '700' },
  recentMeta: { ...typography.caption, marginTop: 1 },
  skipHint: {
    ...typography.caption,
    textAlign: 'center',
    marginTop: spacing.xs,
    color: colors.inkFaint,
  },
});
