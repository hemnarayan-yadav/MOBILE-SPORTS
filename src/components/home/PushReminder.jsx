// "Notifications are off" — on the home screen, for somebody who said no when
// the app asked (hooks/usePush.js `usePushFirstAsk`) or switched them off in the
// phone's settings. Closing it puts it away for a month, not for good.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { usePushPermission } from '../../hooks/usePush.js';
import { AUTH_STATUS, useAuthStore } from '../../store/authStore.js';
import { useUiStore } from '../../store/uiStore.js';
import { MIN_TOUCH, RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import AppText from '../common/AppText.jsx';

const REMIND_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export default function PushReminder() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const signedIn = useAuthStore((s) => s.status === AUTH_STATUS.AUTHENTICATED);
  const asked = useUiStore((s) => s.pushAsked);
  const hiddenAt = useUiStore((s) => s.pushReminderHiddenAt);
  const hide = useUiStore((s) => s.hidePushReminder);
  const permission = usePushPermission();

  // Nothing while the first question is still to be asked or the answer is not
  // known: a reminder must not race the dialog it is about.
  const off = permission.canAsk || permission.blocker === 'denied';
  if (!signedIn || !asked || !off) return null;
  if (hiddenAt && Date.now() - hiddenAt < REMIND_AFTER_MS) return null;

  // Where the phone would no longer show its own question, only its settings can
  // turn notifications on.
  const turnOn = () => (permission.canAsk ? permission.ask() : permission.openSettings());

  return (
    <View style={[styles.strip, { backgroundColor: colors.surface2, borderColor: colors.border }]}>
      <Ionicons name="notifications-off-outline" size={20} color={colors.brandStrong} />
      <Pressable onPress={turnOn} accessibilityRole="button" style={styles.text}>
        <AppText weight="semibold">{t('app.pushOffTitle')}</AppText>
        <AppText variant="small" tone="brandStrong" weight="semibold">
          {t('app.pushOffAction')}
        </AppText>
      </Pressable>
      <Pressable
        onPress={() => hide(Date.now())}
        accessibilityRole="button"
        accessibilityLabel={t('common.close')}
        style={styles.close}
      >
        <Ionicons name="close" size={20} color={colors.muted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingLeft: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  text: { flex: 1, minHeight: MIN_TOUCH, justifyContent: 'center', paddingVertical: SPACING.sm },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
