import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AuthDivider, AuthFooterLink, AuthScaffold } from '@/components/auth/AuthScaffold';
import { Badge, Body, Button, TextField } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { colors, spacing, typography } from '@/theme/tokens';

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
}

export default function SignupScreen() {
  const router = useRouter();
  const { signUp, signInDemo, busy, error, clearError } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [demoBusy, setDemoBusy] = useState(false);

  const submit = () => {
    clearError();
    const next: FieldErrors = {};
    if (name.trim().length < 2) next.name = 'Tell Nemo what to call you.';
    if (!EMAIL_PATTERN.test(email.trim())) next.email = 'Enter a valid email address.';
    if (password.length < 8) next.password = 'Use at least 8 characters.';
    setFieldErrors(next);
    if (Object.keys(next).length) return;
    void signUp(name, email, password).catch(() => {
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
      title="Start with a clearer month"
      subtitle="One account, one calm place for income, spending and the goals you actually care about."
      error={error}
      footer={
        <AuthFooterLink
          prompt="Already have an account?"
          action="Sign in"
          onPress={() => {
            clearError();
            setFieldErrors({});
            router.replace('/login');
          }}
        />
      }
    >
      <TextField
        label="Your name"
        value={name}
        onChangeText={(value) => {
          setName(value);
          if (fieldErrors.name) setFieldErrors((current) => ({ ...current, name: undefined }));
        }}
        placeholder="Alex Rivera"
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        icon="person-outline"
        error={fieldErrors.name}
      />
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
        placeholder="At least 8 characters"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        icon="lock-closed-outline"
        helper="Passwords are hashed on the server. Nemo never stores the raw value."
        error={fieldErrors.password}
        returnKeyType="go"
        onSubmitEditing={submit}
      />

      <Button label="Create my account" icon="arrow-forward" onPress={submit} loading={busy && !demoBusy} disabled={demoBusy} />

      <AuthDivider label="or look around first" />

      <Button
        label="Explore the demo"
        variant="secondary"
        icon="play-circle-outline"
        iconPosition="left"
        onPress={demo}
        loading={demoBusy}
        disabled={busy && !demoBusy}
      />

      <View style={styles.note}>
        <Badge label="No card, no bank login" tone="info" icon="shield-checkmark-outline" />
        <Body muted style={styles.noteCopy}>
          Onboarding is six short steps. A bank statement is optional, and you can edit every answer
          later in Settings.
        </Body>
      </View>
      <Text style={styles.terms}>
        By continuing you agree to keep your own data accurate. This prototype stores your inputs
        locally on the Nemo API.
      </Text>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  note: { marginTop: spacing.lg, gap: spacing.sm },
  noteCopy: { ...typography.caption, lineHeight: 18 },
  terms: {
    ...typography.caption,
    color: colors.inkFaint,
    marginTop: spacing.lg,
    lineHeight: 17,
    textAlign: 'center',
  },
});
