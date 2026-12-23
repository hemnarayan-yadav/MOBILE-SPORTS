// "Follow KhelScore on Instagram" — a one-line strip on the home screen, no
// taller than the Instagram mark itself (owner, 2026-12-22). A tap opens the profile in the Instagram app (lib/instagram.js).
// It is shown to everybody, signed in or not, and asks nothing of the phone.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';
import { openInstagram } from '../../lib/instagram.js';
import { RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import AppText from '../common/AppText.jsx';

// Instagram's own pink, for its mark only.
const INSTAGRAM_PINK = '#E1306C';

export default function InstagramCard() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={openInstagram}
      accessibilityRole="link"
      accessibilityLabel={t('app.instagramLabel')}
      testID="instagram-card"
      hitSlop={4}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Ionicons name="logo-instagram" size={24} color={INSTAGRAM_PINK} />
      <AppText weight="semibold" numberOfLines={1} style={styles.text}>
        {t('app.instagramTitle')}
      </AppText>
      <Ionicons name="open-outline" size={16} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  text: { flex: 1 },
});
