import { useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, ContentWidth, IconButton, Logo, Notice, Screen, Title } from '@/components/ui';
import { colors, spacing, typography } from '@/theme/tokens';

export function AuthScaffold({
  title,
  subtitle,
  children,
  error,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  error?: string | null;
  footer?: React.ReactNode;
}) {
  const router = useRouter();

  return (
    <Screen contentStyle={styles.content}>
      <ContentWidth>
        <View style={styles.topBar}>
          <IconButton
            icon="arrow-back"
            label="Back to welcome"
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/splash');
            }}
          />
          <Logo />
          <View style={styles.spacer} />
        </View>

        <View style={styles.heading}>
          <Title variant="hero">{title}</Title>
          <Body muted style={styles.subtitle}>
            {subtitle}
          </Body>
        </View>

        {error ? <Notice message={error} tone="alert" style={styles.notice} /> : null}

        <View style={styles.form}>{children}</View>

        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </ContentWidth>
    </Screen>
  );
}

export function AuthFooterLink({
  prompt,
  action,
  onPress,
}: {
  prompt: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <Text style={styles.footerText}>
      {prompt}{' '}
      <Text accessibilityRole="link" onPress={onPress} style={styles.footerAction}>
        {action}
      </Text>
    </Text>
  );
}

export function AuthDivider({ label }: { label: string }) {
  return (
    <View style={styles.dividerRow}>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerLabel}>{label}</Text>
      <View style={styles.dividerLine} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, justifyContent: 'flex-start' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  spacer: { width: 42 },
  heading: { marginBottom: spacing.lg },
  subtitle: { marginTop: spacing.sm, maxWidth: 440 },
  notice: { marginBottom: spacing.lg },
  form: { gap: 0 },
  footer: { marginTop: spacing.xl, alignItems: 'center' },
  footerText: { ...typography.bodyMuted, textAlign: 'center' },
  footerAction: { color: colors.tealDeep, fontWeight: '800' },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginVertical: spacing.xl,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerLabel: { ...typography.caption, letterSpacing: 0.6, textTransform: 'uppercase' },
});
