import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import NemoMascot3D from '@/components/three/NemoMascot3D';
import type { NemoMood } from '@/components/three/types';
import { Badge, Body, Button, ContentWidth, Logo, Notice, Screen, Title } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { colors, radius, shadows, spacing, typography } from '@/theme/tokens';

const MOOD_CYCLE: NemoMood[] = ['happy', 'thinking', 'idle', 'celebrating'];

const VALUE_PROPS: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; body: string }[] = [
  {
    icon: 'sparkles-outline',
    title: 'Grounded in your real numbers',
    body: 'Nemo reads your actual income, spending and goals. It never invents a figure.',
  },
  {
    icon: 'water-outline',
    title: 'A calm view of the month',
    body: 'One place for what came in, what went out, and what is genuinely left.',
  },
  {
    icon: 'mic-outline',
    title: 'Set up by typing or talking',
    body: 'Six short steps, plus an optional bank statement review. Under three minutes.',
  },
];

export default function SplashScreen() {
  const router = useRouter();
  const { signInDemo, busy, error, clearError } = useAuth();
  const [mood, setMood] = useState<NemoMood>('happy');
  const [moodIndex, setMoodIndex] = useState(0);
  const intro = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(intro, {
      toValue: 1,
      duration: 620,
      useNativeDriver: true,
    }).start();
  }, [intro]);

  const cycleMood = () => {
    const next = (moodIndex + 1) % MOOD_CYCLE.length;
    setMoodIndex(next);
    setMood(MOOD_CYCLE[next] ?? 'happy');
  };

  const exploreDemo = () => {
    clearError();
    void signInDemo().catch(() => {
      // The context surfaces the API message in the Notice below.
    });
  };

  return (
    <Screen contentStyle={styles.content}>
      <ContentWidth>
        <View style={styles.topBar}>
          <Logo />
          <Badge label="Private beta" tone="info" icon="lock-closed-outline" />
        </View>

        <View style={styles.stage}>
          <View style={styles.stageGlow} />
          <View style={styles.stageHalo} />
          <View style={styles.mascot}>
            <NemoMascot3D size={264} mood={mood} interactive onTap={cycleMood} />
          </View>
          <View style={styles.stageBadgeLeft}>
            <Badge label="Live 3D companion" tone="positive" icon="ellipse" />
          </View>
          <View style={styles.stageBadgeRight}>
            <Badge label="Tap to say hi" tone="neutral" icon="hand-left-outline" />
          </View>
        </View>

        <Animated.View
          style={{
            opacity: intro,
            transform: [
              {
                translateY: intro.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }),
              },
            ],
          }}
        >
          <Text style={[typography.display, styles.headline]}>
            Your money, with a companion{'\n'}who actually gets it.
          </Text>
          <Body muted style={styles.subhead}>
            Nemo turns the numbers you already have into calm, specific guidance. No jargon, no
            judgment, no cold trading screens.
          </Body>

          <View style={styles.valueList}>
            {VALUE_PROPS.map((item) => (
              <View key={item.title} style={styles.valueRow}>
                <View style={styles.valueIcon}>
                  <Ionicons name={item.icon} size={19} color={colors.tealDeep} />
                </View>
                <View style={styles.valueCopy}>
                  <Text style={styles.valueTitle}>{item.title}</Text>
                  <Text style={styles.valueBody}>{item.body}</Text>
                </View>
              </View>
            ))}
          </View>
        </Animated.View>

        {error ? <Notice message={error} tone="alert" style={styles.notice} /> : null}

        <View style={styles.actions}>
          <Button
            label="Get started"
            icon="arrow-forward"
            onPress={() => {
              clearError();
              router.push('/signup');
            }}
            disabled={busy}
          />
          <Button
            label={busy ? 'Opening the demo…' : 'Explore demo'}
            variant="secondary"
            icon="play-circle-outline"
            iconPosition="left"
            onPress={exploreDemo}
            loading={busy}
          />
          <Button
            label="I already have an account"
            variant="ghost"
            onPress={() => {
              clearError();
              router.push('/login');
            }}
            disabled={busy}
          />
        </View>

        <Text style={styles.footnote}>
          Demo signs you in as Alex, a fully seeded profile with statements, budgets and goals.
          Your own account starts clean.
        </Text>
      </ContentWidth>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.md, paddingBottom: spacing.xxl },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  stage: {
    height: 330,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: -6,
    marginBottom: spacing.sm,
  },
  stageGlow: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: colors.tealTint,
    opacity: 0.9,
  },
  stageHalo: {
    position: 'absolute',
    width: 250,
    height: 250,
    borderRadius: 125,
    borderWidth: 1,
    borderColor: '#D5F4EF',
  },
  mascot: { marginTop: -6 },
  stageBadgeLeft: { position: 'absolute', left: 4, top: 22 },
  stageBadgeRight: { position: 'absolute', right: 4, bottom: 26 },
  headline: { marginTop: spacing.sm, textAlign: 'left' },
  subhead: { marginTop: spacing.md, maxWidth: 480 },
  valueList: { marginTop: spacing.xl, gap: spacing.md },
  valueRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  valueIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  valueCopy: { flex: 1, paddingTop: 1 },
  valueTitle: { ...typography.body, fontWeight: '800', color: colors.ink },
  valueBody: { ...typography.caption, marginTop: 2, lineHeight: 18 },
  notice: { marginTop: spacing.lg },
  actions: { marginTop: spacing.xl, gap: spacing.sm },
  footnote: {
    ...typography.caption,
    textAlign: 'center',
    marginTop: spacing.lg,
    lineHeight: 18,
    paddingHorizontal: spacing.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
