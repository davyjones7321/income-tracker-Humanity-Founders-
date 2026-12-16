import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import {
  CommitmentsStep,
  ExpensesStep,
  GoalsStep,
  IncomeStep,
  OnboardingHeader,
  PersonalStep,
  StatementStep,
  VoiceModeBar,
} from '@/components/onboarding';
import type { OnboardingMode, StepError } from '@/components/onboarding';
import { Button, ContentWidth, Notice, Screen } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { api, ApiError } from '@/services/api';
import {
  draftFromProfile,
  nextStep,
  patchForStep,
  previousStep,
  validateStep,
} from '@/services/onboarding';
import type { OnboardingDraft, OnboardingStepId } from '@/services/onboarding';
import { colors, spacing, typography } from '@/theme/tokens';

const LAST_STEP: OnboardingStepId = 6;

const clampStep = (value: number): OnboardingStepId => {
  if (!Number.isFinite(value)) return 1;
  const rounded = Math.round(value);
  return Math.min(LAST_STEP, Math.max(1, rounded)) as OnboardingStepId;
};

const errorMessage = (caught: unknown, fallback: string): string =>
  caught instanceof ApiError ? caught.message : fallback;

export default function OnboardingScreen() {
  const { status, refreshUser } = useAuth();
  const router = useRouter();

  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [step, setStep] = useState<OnboardingStepId>(1);
  const [draft, setDraft] = useState<OnboardingDraft>(() => draftFromProfile(null));
  const [mode, setMode] = useState<OnboardingMode>('manual');
  const [stepError, setStepError] = useState<StepError | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    if (status !== 'signedIn') return undefined;

    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    api.onboarding
      .get()
      .then((state) => {
        if (cancelled) return;
        setDraft(draftFromProfile(state.profile));
        setStep(clampStep(state.step));
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setLoadError(errorMessage(caught, 'Nemo could not load your plan. Try again in a moment.'));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [status, attempt]);

  const update = useCallback((patch: Partial<OnboardingDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setStepError(null);
    setSaveError(null);
  }, []);

  const finish = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setStepError(null);
    setSaveError(null);
    try {
      await api.onboarding.complete();
      await refreshUser();
      router.replace('/(tabs)/home');
    } catch (caught) {
      setSaveError(errorMessage(caught, 'Nemo could not finish setup. Try again.'));
    } finally {
      setBusy(false);
    }
  }, [busy, refreshUser, router]);

  const handleNext = useCallback(async () => {
    if (busy) return;
    const validation = validateStep(step, draftRef.current);
    if (!validation.ok) {
      setStepError({
        message: validation.message ?? 'Check this step before continuing.',
        field: validation.field,
      });
      setSaveError(null);
      return;
    }

    setStepError(null);
    setSaveError(null);

    if (step === LAST_STEP) {
      await finish();
      return;
    }

    const target = nextStep(step);
    setBusy(true);
    try {
      await api.onboarding.save({ ...patchForStep(step, draftRef.current), step: target });
      setStep(target);
    } catch (caught) {
      setSaveError(errorMessage(caught, 'Nemo could not save that just now. Try again.'));
    } finally {
      setBusy(false);
    }
  }, [busy, finish, step]);

  const handleBack = useCallback(async () => {
    if (busy || step === 1) return;
    setStepError(null);
    setSaveError(null);

    const target = previousStep(step);
    const patch = patchForStep(step, draftRef.current);
    if (Object.keys(patch).length === 0) {
      setStep(target);
      return;
    }

    setBusy(true);
    try {
      await api.onboarding.save({ ...patch, step: target });
    } catch {
      // Going back should never be blocked by a failed save. Prefer the silent retry.
    } finally {
      setBusy(false);
      setStep(target);
    }
  }, [busy, step]);

  const body = useMemo(() => {
    switch (step) {
      case 1:
        return <PersonalStep draft={draft} update={update} error={stepError} />;
      case 2:
        return <IncomeStep draft={draft} update={update} error={stepError} />;
      case 3:
        return <ExpensesStep draft={draft} update={update} error={stepError} />;
      case 4:
        return <CommitmentsStep draft={draft} update={update} error={stepError} />;
      case 5:
        return <GoalsStep draft={draft} update={update} error={stepError} />;
      default:
        return (
          <StatementStep
            draft={draft}
            update={update}
            error={stepError}
            onSkip={() => {
              void finish();
            }}
          />
        );
    }
  }, [draft, finish, step, stepError, update]);

  if (status !== 'signedIn' || loading) {
    return (
      <Screen scroll={false} contentStyle={styles.loadingContent}>
        <View style={[styles.loading, styles.loadingCenter]}>
          <ActivityIndicator size="small" color={colors.teal} />
          <Text style={styles.loadingText}>Getting your plan ready…</Text>
        </View>
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen contentStyle={styles.loadingContent}>
        <View style={styles.loading}>
          <Notice
            tone="alert"
            message={loadError}
            action={
              <Button
                label="Retry"
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => setAttempt((value) => value + 1)}
              />
            }
          />
          <Text style={styles.loadingText}>
            Your answers are safe on the server. Retry when the connection is back.
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <View>
          {saveError || stepError ? (
            <Notice
              tone="alert"
              message={saveError ?? stepError?.message ?? ''}
              style={styles.footerNotice}
            />
          ) : null}
          <View style={styles.footerRow}>
            {step > 1 ? (
              <Button
                label="Back"
                variant="secondary"
                onPress={() => {
                  void handleBack();
                }}
                disabled={busy}
                fullWidth={false}
                style={styles.backButton}
              />
            ) : null}
            <Button
              label={step === LAST_STEP ? 'Finish setup' : 'Continue'}
              icon={step === LAST_STEP ? 'checkmark' : 'arrow-forward'}
              onPress={() => {
                void handleNext();
              }}
              loading={busy}
              style={styles.nextButton}
            />
          </View>
          <Text style={styles.footerHint}>
            {step === LAST_STEP
              ? 'The statement is optional. Finish whenever you are ready.'
              : 'Your answers save when you continue.'}
          </Text>
        </View>
      }
    >
      <ContentWidth>
        <OnboardingHeader
          step={step}
          mode={mode}
          onModeChange={setMode}
          onBack={
            step > 1
              ? () => {
                  void handleBack();
                }
              : null
          }
        />

        {mode === 'voice' ? (
          <VoiceModeBar key={`voice-${step}`} step={step} draft={draft} onApply={update} />
        ) : null}

        <View style={styles.body}>{body}</View>

        <Text style={styles.footnote}>
          You can revisit any step later. Nothing here is locked in.
        </Text>
      </ContentWidth>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loadingContent: { flexGrow: 1, justifyContent: 'center' },
  loading: { gap: spacing.md, paddingVertical: spacing.xxxl },
  loadingCenter: { alignItems: 'center' },
  loadingText: { ...typography.bodyMuted, textAlign: 'center' },
  body: { gap: spacing.sm },
  footerNotice: { marginBottom: spacing.sm },
  footerRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'stretch' },
  backButton: { flex: 0.4, minWidth: 96 },
  nextButton: { flex: 1 },
  footerHint: {
    ...typography.caption,
    textAlign: 'center',
    color: colors.inkFaint,
    marginTop: spacing.sm,
  },
  footnote: {
    ...typography.caption,
    color: colors.inkFaint,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
});
