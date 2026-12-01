// Adapted from frontend/src/components/team/TeamCard.jsx: the same card, with
// the hairline border standing in for the web's hover glow.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { MIN_TOUCH, RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { sizedImage } from '../../utils/image.js';
import { locationLabel } from '../../utils/india.js';
import AppText from '../common/AppText.jsx';
import { StatusBadge } from '../common/Badge.jsx';
import { useAccent } from '../v2/V2Bits.jsx';

const RING = 68;
const LOGO = 62;
// Logos are drawn for a white ground, in both themes.
const LOGO_BACKGROUND = '#FFFFFF';

// What the squad is made of, in the colours each role has everywhere else.
const SQUAD_STATS = Object.freeze([
  { key: 'players', tone: 'text' },
  { key: 'raider', tone: 'brandStrong' },
  { key: 'defender', tone: 'defender' },
  { key: 'all_rounder', tone: 'allrounder' },
]);

// "RB · Rohtak": the short name, then the city or else the chosen location.
function teamPlace(team) {
  const place = team.city || locationLabel(team.location);
  return place ? `${team.shortName} · ${place}` : team.shortName;
}

// The logo whole in a white disc, or the short name on ink, inside a still ring
// of the team's colour: a list of these must not have a dozen things turning.
function RingedLogo({ team, accent }) {
  const { colors } = useTheme();
  return (
    <View style={styles.ring}>
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="teamRing" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={accent.strong} />
            <Stop offset="0.35" stopColor={accent.light} />
            <Stop offset="0.6" stopColor={accent.pale} />
            <Stop offset="1" stopColor={accent.base} />
          </LinearGradient>
        </Defs>
        <Circle cx={RING / 2} cy={RING / 2} r={RING / 2} fill="url(#teamRing)" />
      </Svg>
      <View style={[styles.logo, { backgroundColor: team.logoUrl ? LOGO_BACKGROUND : colors.ink }]}>
        {team.logoUrl ? (
          <Image
            source={{ uri: sizedImage(team.logoUrl, { width: LOGO }) }}
            style={styles.fill}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <AppText variant="title" display tone="onInk" numberOfLines={1}>
            {team.shortName}
          </AppText>
        )}
      </View>
    </View>
  );
}

/** A team as a card, in its own colour (blue when it has none); the whole card is the button. */
export default function TeamCard({ team }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const accent = useAccent(team.accentColor);
  const inactive = team.status === 'inactive';
  return (
    <Pressable
      onPress={() => router.push(`/team/${team.id}`)}
      accessibilityRole="button"
      accessibilityLabel={t('app.viewTeamLabel', { name: team.name })}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: pressed ? accent.alpha('base', 0.55) : colors.border,
          opacity: inactive ? 0.75 : 1,
        },
      ]}
    >
      <Svg width={190} height={110} viewBox="0 0 190 110" fill="none" style={styles.court}>
        <Path d="M20 -2V92H192M62 -2V92M104 -2V92M150 -2V92" stroke={accent.alpha('base', 0.15)} strokeWidth={2} />
      </Svg>

      <View style={styles.head}>
        <RingedLogo team={team} accent={accent} />
        <View style={styles.flex}>
          <AppText display weight="bold" numberOfLines={2} style={styles.name}>
            {team.name}
          </AppText>
          <AppText variant="small" tone="muted" numberOfLines={1}>
            {teamPlace(team)}
          </AppText>
          {inactive ? <StatusBadge status="inactive" style={styles.status} /> : null}
        </View>
      </View>

      <View style={[styles.stats, { backgroundColor: colors.surface2 }]}>
        {SQUAD_STATS.map(({ key, tone }) => (
          <View key={key} style={styles.stat}>
            <AppText variant="score" tone={tone}>
              {(key === 'players' ? team.squadCount : team.roleCounts?.[key]) ?? 0}
            </AppText>
            <AppText tone="muted" numberOfLines={1} style={styles.statLabel}>
              {t(`team.card.${key}`)}
            </AppText>
          </View>
        ))}
      </View>

      <View style={styles.foot}>
        {team.homeGround ? <Ionicons name="location-outline" size={16} color={colors.muted} /> : null}
        <AppText variant="small" tone="muted" numberOfLines={1} style={styles.flex}>
          {team.homeGround ?? ''}
        </AppText>
        <View style={[styles.view, { backgroundColor: accent.alpha('base', 0.12) }]}>
          <AppText weight="bold" numberOfLines={1} style={[styles.viewText, { color: accent.text }]}>
            {t('team.card.view')}
          </AppText>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  fill: { width: '100%', height: '100%' },
  card: { borderWidth: 1, borderRadius: 24, padding: 18, gap: 14, overflow: 'hidden' },
  court: { position: 'absolute', right: 0, top: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  logo: {
    width: LOGO,
    height: LOGO,
    borderRadius: LOGO / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 24, lineHeight: 29 },
  status: { alignSelf: 'flex-start', marginTop: SPACING.xs },
  stats: { flexDirection: 'row', borderRadius: 16, paddingVertical: 10 },
  stat: { flex: 1, alignItems: 'center' },
  statLabel: { fontSize: 11, lineHeight: 15 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // Wide enough for either language with room to spare, the text filling it:
  // Android measures bold Hindi a hair too narrow, and a button fitted to the
  // text dropped its second word to a line nobody sees.
  view: {
    minHeight: MIN_TOUCH,
    minWidth: 112,
    flexShrink: 0,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    justifyContent: 'center',
  },
  viewText: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
