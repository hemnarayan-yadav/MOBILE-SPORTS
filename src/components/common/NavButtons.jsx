// The round 44px icon buttons at the top of a screen — Back and Home on every
// screen alike (design v2, the player and team screens set the look). Each
// says what it does to a screen reader; there is no visible word.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { MIN_TOUCH, RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';

const ICON = 20;

export function RoundButton({ icon, label, onPress }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.round, { backgroundColor: colors.surface, opacity: pressed ? 0.85 : 1 }]}
    >
      <Ionicons name={icon} size={ICON} color={colors.text} />
    </Pressable>
  );
}

export function BackButton({ onPress }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return <RoundButton icon="chevron-back" label={t('common.back')} onPress={goBack} />;
}

// Home empties the stack rather than stacking home on top of it: this app is
// read by following links, so the way out is one tap from any depth.
export function HomeButton() {
  const { t } = useTranslation();
  const router = useRouter();
  const goHome = () => {
    if (router.canDismiss?.()) router.dismissAll();
    router.navigate('/');
  };
  return <RoundButton icon="home-outline" label={t('nav.home')} onPress={goHome} />;
}

export function BackHomeButtons() {
  return (
    <View style={styles.row}>
      <BackButton />
      <HomeButton />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  round: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
