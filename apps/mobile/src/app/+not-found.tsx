import { useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet } from 'react-native';

import { Body, Button, Card, ContentWidth, Logo, Screen, Title } from '@/components/ui';
import { spacing } from '@/theme/tokens';

export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <Screen>
      <ContentWidth>
        <Logo />
        <Card style={styles.card}>
          <Title variant="hero">That page slipped away</Title>
          <Body muted style={styles.body}>
            Nemo could not find this route. Head back to the start and pick up from there.
          </Body>
          <Button label="Back to Nemo" icon="arrow-forward" onPress={() => router.replace('/')} />
        </Card>
      </ContentWidth>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: spacing.xxl, padding: spacing.xl, gap: spacing.md },
  body: { marginBottom: spacing.sm },
});
