import React, { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { Badge, Card, ChoiceGroup, SectionHeader } from '@/components/ui';
import { CHALLENGE_OPTIONS, GOAL_OPTIONS } from '@/services/onboarding';
import { spacing } from '@/theme/tokens';

import type { StepProps } from './index';

export function GoalsStep({ draft, update, error }: StepProps) {
  const toggleGoal = useCallback(
    (value: string) => {
      update({
        goals: draft.goals.includes(value)
          ? draft.goals.filter((goal) => goal !== value)
          : [...draft.goals, value],
      });
    },
    [draft.goals, update],
  );

  const toggleChallenge = useCallback(
    (value: string) => {
      update({
        challenges: draft.challenges.includes(value)
          ? draft.challenges.filter((challenge) => challenge !== value)
          : [...draft.challenges, value],
      });
    },
    [draft.challenges, update],
  );

  return (
    <View>
      <Card tone="info" style={styles.card}>
        <SectionHeader
          title="Goals"
          subtitle="What you are working toward."
          action={
            <Badge
              label={`${draft.goals.length} selected`}
              tone={draft.goals.length ? 'info' : 'neutral'}
              icon="flag-outline"
            />
          }
        />
        <ChoiceGroup
          options={GOAL_OPTIONS.map((option) => ({
            value: option.id,
            label: option.label,
            emoji: option.emoji,
          }))}
          selected={draft.goals}
          onToggle={toggleGoal}
          multiple
          columns={2}
          error={error?.field === 'goals' ? error.message : null}
        />
      </Card>

      <Card style={styles.card}>
        <SectionHeader
          title="What gets in the way"
          subtitle="Optional. Nemo tunes its nudges around this."
          action={
            <Badge
              label={`${draft.challenges.length} selected`}
              tone={draft.challenges.length ? 'positive' : 'neutral'}
              icon="trail-sign-outline"
            />
          }
        />
        <ChoiceGroup
          options={CHALLENGE_OPTIONS.map((option) => ({
            value: option.id,
            label: option.label,
            emoji: option.emoji,
          }))}
          selected={draft.challenges}
          onToggle={toggleChallenge}
          multiple
          columns={2}
        />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.xl },
});
