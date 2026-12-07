import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOtaUpdate } from '../../hooks/useOtaUpdate.js';
import { SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import AppText from './AppText.jsx';
import Logo from './Logo.jsx';

// An over-the-air update as people see it (hooks/useOtaUpdate.js): a cover
// while it downloads, then the restart into it. It lies over the app with the
// navigator still mounted underneath, for the reason MaintenanceGate.jsx
// gives. A component of its own so the download's progress events re-render
// this and nothing else.
export default function OtaUpdater({ restartable }) {
  const covering = useOtaUpdate(restartable);
  return covering ? <UpdatingCover /> : null;
}

function UpdatingCover() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <SafeAreaView
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]}
      accessibilityViewIsModal
      testID="ota-updating"
    >
      <View style={styles.content}>
        <View style={styles.logo}>
          <Logo height={36} title={t('nav.brand')} />
        </View>
        <AppText variant="title" accessibilityRole="header" style={styles.center}>
          {t('app.updatingTitle')}
        </AppText>
        <AppText tone="muted" style={styles.center}>
          {t('app.updatingBody')}
        </AppText>
        <ActivityIndicator color={colors.brand} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'stretch',
    padding: SPACING.xl,
    gap: SPACING.lg,
  },
  logo: { alignItems: 'center' },
  center: { textAlign: 'center' },
});
