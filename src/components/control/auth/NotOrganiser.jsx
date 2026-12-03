// A signed-in account that does not run competitions: a player's or a
// captain's. KhelScore Control has nothing for it, so it says so and offers to
// sign out — the server would refuse every request it could make anyway.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { signOut } from '../../../api/client.js';
import { SPACING } from '../../../theme/tokens.js';
import { useTheme } from '../../../theme/useTheme.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';

export function useSignOut() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const run = async () => {
    setPending(true);
    try {
      // The local session ends even when the server cannot be told (offline).
      await signOut();
    } finally {
      queryClient.clear();
      setPending(false);
    }
  };
  return { signOut: run, pending };
}

export default function NotOrganiser() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { signOut: leave, pending } = useSignOut();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <View style={styles.content}>
        <AppText variant="title" style={styles.center}>
          {t('app.control.name')}
        </AppText>
        <AppText tone="muted" style={styles.center}>
          {t('app.control.notOrganiser')}
        </AppText>
        <Button variant="secondary" onPress={leave} loading={pending}>
          {t('app.control.signOut')}
        </Button>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', padding: SPACING.xl, gap: SPACING.lg },
  center: { textAlign: 'center' },
});
