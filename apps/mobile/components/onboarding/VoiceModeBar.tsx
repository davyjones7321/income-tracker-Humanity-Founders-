import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Body, Button, Card, Notice } from '@/components/ui';
import type { OnboardingDraft, OnboardingStepId } from '@/services/onboarding';
import {
  applyVoiceTranscript,
  isVoiceSupported,
  speakPrompt,
  startVoiceCapture,
  stopSpeaking,
  voicePromptForStep,
} from '@/services/voice';
import type { VoiceCapture } from '@/services/voice';
import { colors, radius, shadows, spacing, typography } from '@/theme/tokens';

type Phase = 'idle' | 'listening' | 'review';

interface VoiceModeBarProps {
  step: OnboardingStepId;
  draft: OnboardingDraft;
  onApply: (patch: Partial<OnboardingDraft>) => void;
}

export function VoiceModeBar({ step, draft, onApply }: VoiceModeBarProps) {
  const supported = useMemo(() => isVoiceSupported(), []);
  const prompt = voicePromptForStep(step);

  const [phase, setPhase] = useState<Phase>('idle');
  const [transcript, setTranscript] = useState('');
  const [applied, setApplied] = useState<string[]>([]);
  const [appliedToForm, setAppliedToForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const captureRef = useRef<VoiceCapture | null>(null);
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const pulse = useRef(new Animated.Value(0)).current;
  const listening = phase === 'listening';

  useEffect(() => {
    if (!listening) {
      pulse.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.out(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [listening, pulse]);

  useEffect(() => {
    if (step === 6 || muted) {
      stopSpeaking();
      return;
    }
    speakPrompt(prompt);
    return () => {
      stopSpeaking();
    };
  }, [step, prompt, muted]);

  useEffect(
    () => () => {
      captureRef.current?.stop();
      captureRef.current = null;
      stopSpeaking();
    },
    [],
  );

  const start = useCallback(() => {
    stopSpeaking();
    captureRef.current?.stop();
    captureRef.current = null;
    setError(null);
    setTranscript('');
    setApplied([]);
    setAppliedToForm(false);
    setPhase('idle');

    const capture = startVoiceCapture({
      onPartial: (text) => {
        setTranscript(text);
        setPhase('listening');
      },
      onFinal: (text) => {
        const result = applyVoiceTranscript(step, text, draftRef.current);
        setTranscript(text);
        if (Object.keys(result.patch).length > 0) {
          onApply(result.patch);
          setApplied(result.applied);
          setAppliedToForm(true);
        } else {
          setApplied([]);
          setAppliedToForm(false);
        }
        setPhase('review');
      },
      onError: (message) => {
        captureRef.current = null;
        setError(message);
        setPhase('review');
      },
      onEnd: () => {
        captureRef.current = null;
        setPhase((current) => (current === 'listening' ? 'review' : current));
      },
    });

    if (capture) {
      captureRef.current = capture;
      setPhase('listening');
    } else {
      setPhase('review');
    }
  }, [onApply, step]);

  const stop = useCallback(() => {
    captureRef.current?.stop();
    captureRef.current = null;
    setPhase('review');
  }, []);

  const applyManually = useCallback(() => {
    if (!transcript.trim()) return;
    const result = applyVoiceTranscript(step, transcript, draftRef.current);
    if (Object.keys(result.patch).length === 0) {
      setError('I could not pick fields out of that one. Try naming an amount and what it was for.');
      return;
    }
    setError(null);
    onApply(result.patch);
    setApplied(result.applied);
    setAppliedToForm(true);
  }, [onApply, step, transcript]);

  if (step === 6) {
    return (
      <Card tone="info" style={styles.shell}>
        <View style={styles.promptRow}>
          <Ionicons name="sparkles-outline" size={16} color={colors.lavender} />
          <Text style={styles.prompt}>{prompt}</Text>
        </View>
        <Body muted style={styles.versionNote}>
          This step is review only, so there is nothing to say out loud here.
        </Body>
      </Card>
    );
  }

  if (!supported) {
    return (
      <Card style={styles.shell}>
        <View style={styles.fallbackRow}>
          <View style={styles.fallbackIcon}>
            <Ionicons name="laptop-outline" size={22} color={colors.lavender} />
          </View>
          <View style={styles.flex}>
            <Text style={typography.heading}>Voice works in the browser</Text>
            <Body muted style={styles.fallbackBody}>
              Dictation runs on your browser's speech engine. Open Nemo on a laptop to talk this step
              through, or type it here. Every field works the same either way.
            </Body>
          </View>
        </View>
        <View style={styles.promptRow}>
          <Ionicons name="sparkles-outline" size={16} color={colors.lavender} />
          <Text style={styles.prompt}>{prompt}</Text>
        </View>
      </Card>
    );
  }

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.75] });
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] });

  return (
    <Card style={styles.shell}>
      <View style={styles.promptRow}>
        <Ionicons name="sparkles-outline" size={16} color={colors.lavender} />
        <Text style={styles.prompt}>{prompt}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Unmute Nemo voice' : 'Mute Nemo voice'}
          onPress={() => {
            setMuted((prev) => {
              const next = !prev;
              if (next) stopSpeaking();
              else speakPrompt(prompt);
              return next;
            });
          }}
          style={{ padding: 4 }}
        >
          <Ionicons
            name={muted ? 'volume-mute-outline' : 'volume-high-outline'}
            size={18}
            color={colors.lavender}
          />
        </Pressable>
      </View>

      <View style={styles.micArea}>
        {listening ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.pulse, { opacity, transform: [{ scale }] }]}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={listening ? 'Stop listening' : 'Start voice input'}
          accessibilityState={{ busy: listening }}
          onPress={listening ? stop : start}
          style={({ pressed }) => [
            styles.mic,
            listening && styles.micActive,
            pressed && styles.micPressed,
          ]}
        >
          <Ionicons name={listening ? 'stop' : 'mic'} size={30} color={colors.white} />
        </Pressable>
      </View>
      <Text style={styles.micHint}>{listening ? 'Listening. Tap to stop.' : 'Tap to talk'}</Text>

      {transcript ? (
        <View style={styles.transcriptBox}>
          <Text style={styles.transcriptLabel}>What Nemo heard</Text>
          <Text style={styles.transcript}>{transcript}</Text>
        </View>
      ) : null}

      {error ? <Notice tone="alert" message={error} style={styles.notice} /> : null}

      {applied.length > 0 ? (
        <View style={styles.applied}>
          <Text style={styles.appliedLabel}>Added to your form</Text>
          <View style={styles.chipWrap}>
            {applied.map((label) => (
              <View key={label} style={styles.chip}>
                <Ionicons name="checkmark" size={11} color={colors.tealDeep} />
                <Text style={styles.chipText}>{label}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {phase === 'review' && transcript && applied.length === 0 ? (
        <Body muted style={styles.versionNote}>
          I could not spot a field in that. Try naming the amount and what it was for.
        </Body>
      ) : null}

      {phase === 'review' ? (
        <View style={styles.actions}>
          {!appliedToForm && transcript ? (
            <Button label="Apply to form" icon="checkmark" onPress={applyManually} />
          ) : null}
          <Button
            label="Speak again"
            variant="secondary"
            icon="mic-outline"
            iconPosition="left"
            onPress={start}
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  shell: { marginBottom: spacing.xl, alignItems: 'stretch' },
  flex: { flex: 1 },
  promptRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  prompt: {
    ...typography.caption,
    flex: 1,
    color: colors.inkMuted,
    lineHeight: 19,
  },
  micArea: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
    height: 132,
  },
  pulse: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.tealSoft,
  },
  mic: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.teal,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.glowTeal,
  },
  micActive: { backgroundColor: colors.tealDeep },
  micPressed: { opacity: 0.88, transform: [{ scale: 0.97 }] },
  micHint: {
    ...typography.caption,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  transcriptBox: {
    marginTop: spacing.lg,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md,
    gap: 4,
  },
  transcriptLabel: {
    ...typography.label,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  transcript: { ...typography.body, fontWeight: '600' },
  notice: { marginTop: spacing.md },
  applied: { marginTop: spacing.md, gap: spacing.sm },
  appliedLabel: { ...typography.caption, color: colors.tealDeep, fontWeight: '800' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.tealTint,
    borderWidth: 1,
    borderColor: '#C8F2EC',
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  chipText: { ...typography.caption, color: colors.tealDeep, fontWeight: '700' },
  versionNote: { marginTop: spacing.md, fontSize: 13, lineHeight: 19 },
  actions: { marginTop: spacing.lg, gap: spacing.sm },
  fallbackRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  fallbackIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.lavenderTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackBody: { marginTop: 4, fontSize: 13, lineHeight: 19 },
});
