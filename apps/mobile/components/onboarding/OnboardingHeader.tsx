import React from 'react';
import { StyleSheet, View } from 'react-native';

import { Body, IconButton, SegmentedControl, StepIndicator, Title } from '@/components/ui';
import { ONBOARDING_STEPS } from '@/services/onboarding';
import type { OnboardingStepId } from '@/services/onboarding';
import { spacing } from '@/theme/tokens';

export type OnboardingMode = 'manual' | 'voice';

const STEP_LABELS = ONBOARDING_STEPS.map((entry) => entry.eyebrow);

interface OnboardingHeaderProps {
  step: OnboardingStepId;
  mode: OnboardingMode;
  onModeChange: (mode: OnboardingMode) => void;
  /** Null on step 1, where there is nowhere to go back to. */
  onBack: (() => void) | null;
}

export function OnboardingHeader({ step, mode, onModeChange, onBack }: OnboardingHeaderProps) {
  const current = ONBOARDING_STEPS[step - 1];

  return (
    <View style={styles.wrap}>
      <View style={styles.progressRow}>
        {onBack ? (
          <IconButton icon="arrow-back" label="Back to the previous step" onPress={onBack} />
        ) : (
          <View style={styles.backPlaceholder} />
        )}
        <View style={styles.progress}>
          <StepIndicator total={ONBOARDING_STEPS.length} current={step} labels={STEP_LABELS} />
        </View>
      </View>

      <View style={styles.heading}>
        <Title variant="hero">{current.title}</Title>
        <Body muted style={styles.blurb}>
          {current.blurb}
        </Body>
      </View>

      <SegmentedControl<OnboardingMode>
        options={[
          { value: 'manual', label: 'Manual', icon: 'create-outline' },
          { value: 'voice', label: 'Voice', icon: 'mic-outline' },
        ]}
        value={mode}
        onChange={onModeChange}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.xl },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.xxl,
  },
  backPlaceholder: { width: 42, height: 42 },
  progress: { flex: 1 },
  heading: { gap: spacing.sm, marginBottom: spacing.lg },
  blurb: { maxWidth: 460 },
});
