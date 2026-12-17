import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import SavingsOrb3D from '@/components/three/SavingsOrb3D';
import {
  AmountField,
  Badge,
  Body,
  Button,
  Card,
  ContentWidth,
  Notice,
  Screen,
  SectionHeader,
  TextField,
  Title,
} from '@/components/ui';
import { api, ApiError } from '@/services/api';
import { formatDate, formatMoney, parseAmount } from '@/services/format';
import type { Goal, ReviewTransactionInput, Statement, StatementListItem } from '@/services/types';
import { colors, radius, shadows, spacing, typography } from '@/theme/tokens';

export default function GoalsScreen() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [statements, setStatements] = useState<StatementListItem[]>([]);
  const [pendingStatement, setPendingStatement] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [savingGoal, setSavingGoal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Goal form
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [{ goals: gList }, { statements: sList }] = await Promise.all([
        api.finance.goals.list(),
        api.statements.list(),
      ]);
      setGoals(gList);
      setStatements(sList);
      setSelectedGoalId((prev) =>
        prev && gList.some((g) => g.id === prev) ? prev : gList[0]?.id ?? null,
      );
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not load goals and statements.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeGoal = useMemo(
    () => goals.find((g) => g.id === selectedGoalId) ?? goals[0] ?? null,
    [goals, selectedGoalId],
  );

  const orbProgress = activeGoal
    ? Math.max(0, Math.min(1, activeGoal.currentAmount / Math.max(1, activeGoal.targetAmount)))
    : 0;

  const resetGoalForm = () => {
    setShowGoalForm(false);
    setEditingGoalId(null);
    setGoalTitle('');
    setGoalTarget('');
    setGoalCurrent('');
  };

  const handleSaveGoal = async () => {
    const targetAmount = parseAmount(goalTarget);
    const currentAmount = parseAmount(goalCurrent || '0');
    if (!goalTitle.trim() || targetAmount <= 0) {
      setError('Enter a goal title and a target amount greater than 0.');
      return;
    }
    setSavingGoal(true);
    setError(null);
    try {
      if (editingGoalId) {
        await api.finance.goals.update(editingGoalId, {
          title: goalTitle.trim(),
          targetAmount,
          currentAmount,
        });
        setBanner('Savings goal updated.');
      } else {
        const { goal } = await api.finance.goals.create({
          title: goalTitle.trim(),
          targetAmount,
          currentAmount,
        });
        setSelectedGoalId(goal.id);
        setBanner('Savings goal created.');
      }
      resetGoalForm();
      await loadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Failed to save goal.');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleContribute = async (goal: Goal, delta: number) => {
    setError(null);
    try {
      await api.finance.goals.update(goal.id, {
        currentAmount: Math.round((goal.currentAmount + delta) * 100) / 100,
      });
      setBanner(`Added ${formatMoney(delta)} to ${goal.title}.`);
      await loadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Failed to update savings progress.');
    }
  };

  const handleDeleteGoal = async (id: string) => {
    setError(null);
    try {
      await api.finance.goals.remove(id);
      setBanner('Goal removed.');
      await loadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Failed to delete goal.');
    }
  };

  const handlePickStatement = async () => {
    setError(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', '*/*'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setUploading(true);
      const { statement } = await api.statements.upload({
        uri: asset.uri,
        name: asset.name ?? 'statement.pdf',
        mimeType: asset.mimeType ?? 'application/pdf',
        file: (asset as { file?: File }).file ?? null,
      });
      if (statement.status === 'failed') {
        setError(statement.errorMessage ?? 'Could not extract transactions from that PDF.');
      } else {
        setPendingStatement(statement);
        setBanner(`Extracted ${statement.summary?.transactions.length ?? 0} transactions from ${statement.filename}.`);
      }
      await loadAll();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'PDF upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmStatement = async () => {
    if (!pendingStatement?.summary?.transactions?.length) return;
    setConfirming(true);
    setError(null);
    try {
      const rows: ReviewTransactionInput[] = pendingStatement.summary.transactions.map((t) => ({
        type: t.type,
        category: t.category,
        amount: t.amount,
        description: t.description,
        date: t.date,
      }));
      const res = await api.statements.confirm(pendingStatement.id, rows);
      setBanner(`Imported ${res.inserted} transactions (${res.skipped} duplicates skipped).`);
      setPendingStatement(null);
      await loadAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not import statement transactions.');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <Screen contentStyle={styles.content}>
      <ContentWidth>
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Goals & Statements</Text>
            <Title variant="hero">Watch savings grow</Title>
          </View>
          <Badge label={`${goals.length} goals`} tone="positive" icon="flag-outline" />
        </View>

        {banner ? (
          <Notice
            tone="positive"
            message={banner}
            style={styles.notice}
            action={<Button label="Dismiss" size="sm" variant="ghost" fullWidth={false} onPress={() => setBanner(null)} />}
          />
        ) : null}

        {error ? <Notice tone="alert" message={error} style={styles.notice} /> : null}

        <Card style={styles.stage}>
          <SavingsOrb3D progress={orbProgress} size={220} interactive />
          <View style={styles.readout}>
            <Text style={styles.percent}>{Math.round(orbProgress * 100)}%</Text>
            <Text style={styles.readoutLabel}>
              {activeGoal
                ? `${activeGoal.title} · ${formatMoney(activeGoal.currentAmount)} of ${formatMoney(activeGoal.targetAmount)}`
                : 'Create a savings goal below'}
            </Text>
          </View>
        </Card>

        <SectionHeader
          title="Savings goals"
          subtitle="Tap a goal to inspect it in the 3D orb"
          action={
            <Button
              label={showGoalForm ? 'Close' : 'New goal'}
              size="sm"
              icon={showGoalForm ? 'close' : 'add'}
              fullWidth={false}
              onPress={() => {
                if (showGoalForm) resetGoalForm();
                else setShowGoalForm(true);
              }}
            />
          }
        />

        {showGoalForm ? (
          <Card tone="info" style={styles.formCard}>
            <Text style={typography.heading}>{editingGoalId ? 'Edit goal' : 'New savings goal'}</Text>
            <TextField label="Goal title" value={goalTitle} onChangeText={setGoalTitle} placeholder="Emergency fund" />
            <AmountField label="Target amount" value={goalTarget} onChangeText={setGoalTarget} placeholder="5000" />
            <AmountField label="Saved so far" value={goalCurrent} onChangeText={setGoalCurrent} placeholder="1200" />
            <View style={styles.formActions}>
              <Button label="Cancel" variant="secondary" size="sm" fullWidth={false} onPress={resetGoalForm} />
              <Button
                label={editingGoalId ? 'Update' : 'Create'}
                size="sm"
                fullWidth={false}
                loading={savingGoal}
                onPress={() => void handleSaveGoal()}
              />
            </View>
          </Card>
        ) : null}

        {loading ? (
          <Card style={styles.loadingCard}>
            <ActivityIndicator color={colors.teal} />
            <Body muted>Loading goals…</Body>
          </Card>
        ) : goals.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Body muted>No savings goals yet. Create one to start filling the orb.</Body>
          </Card>
        ) : (
          <View style={styles.stack}>
            {goals.map((goal) => {
              const selected = activeGoal?.id === goal.id;
              const pct = Math.min(100, Math.round((goal.currentAmount / Math.max(1, goal.targetAmount)) * 100));
              return (
                <Pressable key={goal.id} onPress={() => setSelectedGoalId(goal.id)}>
                  <Card style={[styles.goalCard, selected && styles.goalCardActive]}>
                    <View style={styles.goalHeader}>
                      <View>
                        <Text style={styles.goalTitle}>{goal.title}</Text>
                        <Text style={styles.caption}>
                          {formatMoney(goal.currentAmount)} of {formatMoney(goal.targetAmount)} ({pct}%)
                        </Text>
                      </View>
                      <Badge label={selected ? 'Focused' : `${pct}%`} tone={selected ? 'positive' : 'neutral'} />
                    </View>
                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${pct}%` }]} />
                    </View>
                    <View style={styles.goalActions}>
                      <Button
                        label="+$100"
                        size="sm"
                        variant="secondary"
                        fullWidth={false}
                        onPress={() => void handleContribute(goal, 100)}
                      />
                      <Button
                        label="Edit"
                        size="sm"
                        variant="ghost"
                        fullWidth={false}
                        onPress={() => {
                          setEditingGoalId(goal.id);
                          setGoalTitle(goal.title);
                          setGoalTarget(String(goal.targetAmount));
                          setGoalCurrent(String(goal.currentAmount));
                          setShowGoalForm(true);
                        }}
                      />
                      <Button
                        label="Delete"
                        size="sm"
                        variant="danger"
                        fullWidth={false}
                        onPress={() => void handleDeleteGoal(goal.id)}
                      />
                    </View>
                  </Card>
                </Pressable>
              );
            })}
          </View>
        )}

        <SectionHeader
          title="Bank statements"
          subtitle="Upload a PDF statement to extract & import transactions"
          style={styles.sectionTop}
          action={
            <Button
              label={uploading ? 'Uploading…' : 'Upload PDF'}
              size="sm"
              icon="document-attach-outline"
              loading={uploading}
              fullWidth={false}
              onPress={() => void handlePickStatement()}
            />
          }
        />

        {pendingStatement?.summary ? (
          <Card tone="info" style={styles.formCard}>
            <Text style={typography.heading}>Review extracted transactions</Text>
            <Body muted>
              {pendingStatement.filename} · {pendingStatement.summary.transactions.length} items found
            </Body>
            {pendingStatement.summary.transactions.slice(0, 6).map((t, idx) => (
              <View key={`${t.date}-${idx}`} style={styles.extractRow}>
                <Text style={styles.extractDesc} numberOfLines={1}>
                  {t.date} · {t.description}
                </Text>
                <Text style={styles.extractAmt}>
                  {t.type === 'income' ? '+' : '-'}
                  {formatMoney(t.amount)}
                </Text>
              </View>
            ))}
            <View style={styles.formActions}>
              <Button
                label="Discard"
                size="sm"
                variant="secondary"
                fullWidth={false}
                onPress={() => setPendingStatement(null)}
              />
              <Button
                label="Confirm import"
                size="sm"
                fullWidth={false}
                loading={confirming}
                onPress={() => void handleConfirmStatement()}
              />
            </View>
          </Card>
        ) : null}

        <View style={styles.stack}>
          {statements.length === 0 ? (
            <Card>
              <Body muted>No statements uploaded yet. Tap Upload PDF to parse a bank statement.</Body>
            </Card>
          ) : (
            statements.map((st) => (
              <Card key={st.id} style={styles.stmtCard}>
                <View style={styles.goalHeader}>
                  <View style={styles.stmtInfo}>
                    <Ionicons name="document-text-outline" size={18} color={colors.tealDeep} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.goalTitle} numberOfLines={1} ellipsizeMode="middle">
                        {st.filename}
                      </Text>
                      <Text style={styles.caption}>
                        {st.transactionCount} transactions · {formatDate(st.createdAt)}
                      </Text>
                    </View>
                  </View>
                  <Badge
                    label={st.status}
                    tone={st.status === 'confirmed' ? 'positive' : st.status === 'failed' ? 'alert' : 'info'}
                  />
                </View>
              </Card>
            ))
          )}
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
  eyebrow: { ...typography.label, color: colors.lavender, marginBottom: 4 },
  notice: { marginBottom: spacing.md },
  stage: { alignItems: 'center', gap: spacing.sm, marginBottom: spacing.lg, ...shadows.card },
  readout: { alignItems: 'center', marginTop: spacing.xs },
  percent: { ...typography.display, fontSize: 34, color: colors.ink },
  readoutLabel: { ...typography.caption, color: colors.inkMuted, textAlign: 'center' },
  formCard: { gap: spacing.sm, marginBottom: spacing.md },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.xs },
  loadingCard: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  emptyCard: { marginBottom: spacing.md },
  stack: { gap: spacing.sm },
  goalCard: { gap: spacing.sm },
  goalCardActive: { borderColor: colors.teal, backgroundColor: colors.tealTint },
  goalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  goalTitle: { ...typography.heading, fontSize: 15 },
  caption: { ...typography.caption, color: colors.inkMuted },
  track: { height: 10, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.lavender },
  goalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.xs },
  sectionTop: { marginTop: spacing.xl },
  stmtCard: { gap: spacing.xs },
  stmtInfo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  extractRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  extractDesc: { ...typography.caption, color: colors.ink, flex: 1 },
  extractAmt: { ...typography.caption, fontWeight: '700', color: colors.ink },
});
