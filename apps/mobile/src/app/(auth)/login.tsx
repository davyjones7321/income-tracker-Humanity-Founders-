import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthDivider, AuthFooterLink, AuthScaffold } from '@/components/auth/AuthScaffold';
import { Badge, Body, Button, TextField } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { colors, spacing, typography } from '@/theme/tokens';

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export default function LoginScreen() {
  const router = useRouter();
  const { signIn, signInDemo, busy, error, clearError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [demoBusy, setDemoBusy] = useState(false);

  const submit = () => {
    clearError();
    const nextErrors: { email?: string; password?: string } = {};
    if (!EMAIL_PATTERN.test(email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (!password) nextErrors.password = 'Enter your password.';
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    void signIn(email, password).catch(() => {
      // The auth context surfaces the server message.
    });
  };

  const demo = () => {
    clearError();
    setDemoBusy(true);
    void signInDemo()
      .catch(() => {
        // The auth context surfaces the server message.
      })
      .finally(() => setDemoBusy(false));
  };

  return (
    <AuthScaffold
      title="Welcome back"
      subtitle="Pick up where you left off. Nemo keeps your month in view."
      error={error}
      footer={
        <AuthFooterLink
          prompt="New to Nemo?"
          action="Create an account"
          onPress={() => {
            clearError();
            setFieldErrors({});
            router.replace('/signup');
          }}
        />
      }
    >
      <TextField
        label="Email"
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          if (fieldErrors.email) setFieldErrors((current) => ({ ...current, email: undefined }));
        }}
        placeholder="you@example.com"
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        icon="mail-outline"
        error={fieldErrors.email}
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          if (fieldErrors.password) setFieldErrors((current) => ({ ...current, password: undefined }));
        }}
        placeholder="Your password"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        icon="lock-closed-outline"
        error={fieldErrors.password}
        returnKeyType="go"
        onSubmitEditing={submit}
      />

      <Button
        label="Sign in"
        icon="arrow-forward"
        onPress={submit}
        loading={busy && !demoBusy}
        disabled={demoBusy}
      />

      <AuthDivider label="or" />

      <Button
        label="Try the demo account"
        variant="secondary"
        icon="sparkles-outline"
        iconPosition="left"
        onPress={demo}
        loading={demoBusy}
        disabled={busy && !demoBusy}
      />

      <View style={styles.demoNote}>
        <Badge label="Seeded profile" tone="positive" icon="leaf-outline" />
        <Body muted style={styles.demoCopy}>
          Alex has two months of transactions, budgets and a savings goal, so every Nemo answer has
          real numbers behind it.
        </Body>
      </View>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  demoNote: { marginTop: spacing.lg, gap: spacing.sm },
  demoCopy: { ...typography.caption, lineHeight: 18, color: colors.inkMuted },
});
