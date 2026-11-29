// Adapted from frontend/src/components/v2/V2Bits.jsx — design v2 ("Clean
// White"), the building blocks the player, team and tournament screens share.
// The accent shades come from utils/accentPalette.js (`useAccent`), so a new
// colour repaints the glow, the photo ring and the charts at once.
//
// The photo's soft halo is the accent colour fading out (a radial gradient)
// rather than the web's blurred copy of the photo: Android's `blurRadius`
// keeps the circle's hard edge, which read as a grey plate behind the ring.
//
// Motion is two native-driver loops — the glow's opacity and the ring's
// rotation — so nothing re-renders while they run, and neither starts for
// someone who has asked their phone for less motion.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { fontFamily } from '../../theme/fonts.js';
import { MIN_TOUCH, RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { accentColors } from '../../utils/accentPalette.js';
import AppText from '../common/AppText.jsx';
import Avatar from '../common/Avatar.jsx';
import PhotoZoom from '../common/PhotoZoom.jsx';

const HERO_RADIUS = 28;
const CARD_RADIUS = 24;
const TILE_RADIUS = 16;
const PHOTO = 104;
const PHOTO_FRAME = 112;
const PHOTO_BORDER = 3;
const HALO = Math.round(PHOTO_FRAME * 1.7);
const HALO_OFFSET = (PHOTO_FRAME - HALO) / 2;
const GLOW_MS = 3600;
const RING_MS = 5000;
const LINEAR = Easing.linear;

/** The accent shades of a colour, for the current theme. */
export function useAccent(value) {
  const { scheme } = useTheme();
  return useMemo(() => accentColors(value, scheme), [value, scheme]);
}

// A 0 → 1 loop on the native driver, or a still 0 when motion is reduced.
function useLoop(duration) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (cancelled || reduced) return;
        loop = Animated.loop(Animated.timing(value, { toValue: 1, duration, easing: LINEAR, useNativeDriver: true }));
        loop.start();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [value, duration]);
  return value;
}

function RoundButton({ icon, label, onPress }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.round, { backgroundColor: colors.surface, opacity: pressed ? 0.85 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

/** Back and Home on the left, the screen's own actions on the right. */
export function V2Toolbar({ actions }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goHome = () => {
    if (router.canDismiss?.()) router.dismissAll();
    router.navigate('/');
  };
  return (
    <View style={styles.toolbar}>
      <RoundButton
        icon="chevron-back"
        label={t('common.back')}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <RoundButton icon="home-outline" label={t('nav.home')} onPress={goHome} />
      <View style={styles.flex} />
      {actions}
    </View>
  );
}

/**
 * The card with the accent glow and the court drawn faintly behind it;
 * `backdrop` (a team's banner) lies faintly under everything.
 */
export function HeroCard({ accent, backdrop, children }) {
  const { colors } = useTheme();
  const pulse = useLoop(GLOW_MS);
  const opacity = pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.55, 1, 0.55] });
  return (
    <View>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.heroShape,
          {
            backgroundColor: colors.surface,
            boxShadow: `0 0 0 1px ${accent.alpha('base', 0.45)}, 0 0 28px 6px ${accent.alpha('base', 0.4)}`,
            opacity,
          },
        ]}
      />
      <View style={[styles.heroShape, styles.hero, { backgroundColor: colors.surface }]}>
        {backdrop}
        <Svg
          style={StyleSheet.absoluteFill}
          viewBox="0 0 358 360"
          preserveAspectRatio="none"
          fill="none"
          stroke={accent.alpha('base', 0.15)}
          strokeWidth={2}
        >
          <Rect x="14" y="14" width="330" height="230" rx="16" />
          <Path d="M179 14v230M104 14v230M254 14v230M64 14v230M294 14v230" />
        </Svg>
        {children}
      </View>
    </View>
  );
}

/** A photo in the spinning accent ring, over a blurred copy of itself; `badge` sits lower right. */
export function AccentPhoto({ accent, src, name, badge, children }) {
  const { colors } = useTheme();
  const spin = useLoop(RING_MS);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View style={styles.photoFrame}>
      <Svg width={HALO} height={HALO} style={styles.halo} pointerEvents="none">
        <Defs>
          <RadialGradient id="v2halo" cx="50%" cy="50%" r="50%">
            <Stop offset="0.5" stopColor={accent.base} stopOpacity={0.4} />
            <Stop offset="1" stopColor={accent.base} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={HALO / 2} cy={HALO / 2} r={HALO / 2} fill="url(#v2halo)" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
        <Svg width={PHOTO_FRAME} height={PHOTO_FRAME}>
          <Defs>
            <LinearGradient id="v2ring" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={accent.strong} />
              <Stop offset="0.35" stopColor={accent.light} />
              <Stop offset="0.6" stopColor={accent.pale} />
              <Stop offset="1" stopColor={accent.base} />
            </LinearGradient>
          </Defs>
          <Circle cx={PHOTO_FRAME / 2} cy={PHOTO_FRAME / 2} r={PHOTO_FRAME / 2} fill="url(#v2ring)" />
        </Svg>
      </Animated.View>
      <View style={[styles.photo, { borderColor: colors.surface, backgroundColor: colors.surface }]}>
        <PhotoZoom src={src} name={name}>
          {children ?? <Avatar src={src} name={name} ring="none" px={PHOTO - PHOTO_BORDER * 2} />}
        </PhotoZoom>
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: colors.ink, borderColor: colors.surface }]}>
          <AppText display weight="bold" tone="onInk" style={styles.badgeText}>
            {badge}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

/** The three numbers along the foot of a hero card; `highlight` writes one in the brand colour. */
export function StatTrio({ items }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.trio, { borderTopColor: colors.border }]}>
      {items.map(({ label, value, highlight }, index) => (
        <View
          key={label}
          style={[styles.trioCell, index === 1 && { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.border }]}
        >
          <AppText display weight="bold" tone={highlight ? 'brandStrong' : 'text'} style={styles.trioValue}>
            {value}
          </AppText>
          <AppText variant="small" tone="muted">
            {label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** A plain card; `title` and `aside` make its heading row. */
export function V2Card({ title, aside, children, style }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }, style]}>
      {title || aside ? (
        <View style={styles.cardHead}>
          {title ? (
            <AppText display weight="bold" accessibilityRole="header" style={styles.cardTitle}>
              {title}
            </AppText>
          ) : null}
          {aside ? (
            <AppText variant="small" tone="muted">
              {aside}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** A label and a big number side by side — Super 10s, High 5s. */
export function CountTile({ label, value, color }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.countTile, { backgroundColor: colors.surface }]}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <AppText display weight="bold" style={[styles.countValue, { color: color ?? colors.brandStrong }]}>
        {value}
      </AppText>
    </View>
  );
}

/** A row of label/number pairs in equal columns. */
export function NumberRow({ items }) {
  return (
    <View style={styles.numberRow}>
      {items.map(({ label, value }) => (
        <View key={label} style={styles.flex}>
          <AppText display weight="bold" style={styles.numberValue}>
            {value}
          </AppText>
          <AppText variant="small" tone="muted">
            {label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const DONUT_RADIUS = 48;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
// The percentage is digits only, so it is set in Barlow whatever the language.
const DIGITS_FONT = fontFamily({ language: 'en', weight: 'bold', display: true });

/** A success rate (0–1) as a ring, in the raid colour. */
export function Donut({ ratio, text, label }) {
  const { colors } = useTheme();
  const filled = Math.min(1, Math.max(0, ratio ?? 0)) * DONUT_CIRCUMFERENCE;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={112} height={112} viewBox="0 0 112 112">
        <Circle cx="56" cy="56" r={DONUT_RADIUS} fill="none" stroke={colors.surface2} strokeWidth={12} />
        {filled > 0 ? (
          <Circle
            cx="56"
            cy="56"
            r={DONUT_RADIUS}
            fill="none"
            stroke={colors.raider}
            strokeWidth={12}
            strokeLinecap="round"
            strokeDasharray={`${filled} ${DONUT_CIRCUMFERENCE}`}
            transform="rotate(-90 56 56)"
          />
        ) : null}
        <SvgText x="56" y="66" textAnchor="middle" fontSize="30" fontFamily={DIGITS_FONT} fill={colors.text}>
          {text}
        </SvgText>
      </Svg>
    </View>
  );
}

/** A label on the left and its value on the right. */
export function FactLine({ label, value }) {
  return (
    <View style={styles.factLine}>
      <AppText tone="muted">{label}</AppText>
      <AppText weight="bold">{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  round: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroShape: { borderRadius: HERO_RADIUS },
  hero: {
    overflow: 'hidden',
    alignItems: 'center',
    gap: SPACING.md,
    paddingTop: SPACING.xl,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  photoFrame: { width: PHOTO_FRAME, height: PHOTO_FRAME },
  halo: { position: 'absolute', left: HALO_OFFSET, top: HALO_OFFSET },
  photo: {
    position: 'absolute',
    left: 4,
    top: 4,
    width: PHOTO,
    height: PHOTO,
    borderRadius: PHOTO / 2,
    borderWidth: PHOTO_BORDER,
    overflow: 'hidden',
  },
  badge: {
    position: 'absolute',
    right: -8,
    bottom: 0,
    borderWidth: 3,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 1,
  },
  badgeText: { fontSize: 18, lineHeight: 22 },
  trio: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: SPACING.lg,
    marginTop: SPACING.xs,
  },
  trioCell: { flex: 1, alignItems: 'center' },
  trioValue: { fontSize: 32, lineHeight: 38 },
  card: { borderRadius: CARD_RADIUS, padding: 20, gap: SPACING.md },
  cardHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: SPACING.md },
  cardTitle: { fontSize: 24, lineHeight: 28 },
  countTile: {
    flex: 1,
    borderRadius: TILE_RADIUS,
    paddingVertical: 10,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  countValue: { fontSize: 24, lineHeight: 28 },
  numberRow: { flexDirection: 'row', gap: SPACING.sm },
  numberValue: { fontSize: 26, lineHeight: 30 },
  factLine: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.md },
});
