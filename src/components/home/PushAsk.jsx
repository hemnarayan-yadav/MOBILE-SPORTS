// "Never miss a match" — the app's own card asking to allow notifications,
// before the phone's question (hooks/usePush.js `usePushAsk` decides when).
//
// It comes up a moment after the home screen, so the scores are seen first,
// and only while Home is the screen in front — the tabs stay mounted beneath a
// match or the sign-in, and a modal would open over them. It also waits while
// a newer version is being offered (`held`, common/UpdatePrompt.jsx) or an
// update downloads and restarts the app (hooks/useOtaUpdate.js). "Allow" opens the phone's question; "Not
// now", the cross, a tap outside and the back gesture all put it off.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useIsFocused } from 'expo-router';
import * as Updates from 'expo-updates';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { usePushAsk } from '../../hooks/usePush.js';
import { RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import AppText from '../common/AppText.jsx';
import Button from '../common/Button.jsx';
import Sheet from '../common/Sheet.jsx';

export const ASK_DELAY_MS = 1500;
const BADGE_SIZE = 64;

// What a notification brings — each one a kind the server really sends
// (backend modules/push/push.templates.js).
const REASONS = Object.freeze([
  { icon: 'radio-outline', key: 'app.pushAskLive' },
  { icon: 'trophy-outline', key: 'app.pushAskResults' },
  { icon: 'megaphone-outline', key: 'app.pushAskNews' },
]);

export default function PushAsk({ held = false }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { due, allow, later } = usePushAsk();
  const { isDownloading, isUpdatePending } = Updates.useUpdates();
  const focused = useIsFocused();
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), ASK_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  const open = due && settled && focused && !held && !isDownloading && !isUpdatePending;

  return (
    <Sheet open={open} onClose={later} title={t('app.pushAskTitle')}>
      <View style={[styles.badge, { backgroundColor: colors.brandSoft }]}>
        <Ionicons name="notifications" size={32} color={colors.brandStrong} />
      </View>
      <AppText tone="muted">{t('app.pushAskBody')}</AppText>
      <View style={styles.reasons}>
        {REASONS.map(({ icon, key }) => (
          <View key={key} style={styles.reason}>
            <Ionicons name={icon} size={20} color={colors.brandStrong} />
            <AppText style={styles.reasonText}>{t(key)}</AppText>
          </View>
        ))}
      </View>
      <Button onPress={allow}>{t('app.pushAskAllow')}</Button>
      <Button variant="ghost" onPress={later}>
        {t('app.pushAskLater')}
      </Button>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  reasons: { gap: SPACING.md },
  reason: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  reasonText: { flex: 1 },
});
