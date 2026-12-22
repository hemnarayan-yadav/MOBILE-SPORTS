// Adapted from frontend/src/components/tournament/TournamentBits.jsx and
// components/ranking/LeaderboardList.jsx.
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Path, Rect } from 'react-native-svg';
import { RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { IMAGE_WIDTH, sizedImage } from '../../utils/image.js';
import { formatDateRange, formatNumber, formatPercent } from '../../utils/format.js';
import { locationLabel } from '../../utils/india.js';
import { medalOf, rankRing, rankTone } from '../../utils/medals.js';
import AppText from '../common/AppText.jsx';
import Avatar from '../common/Avatar.jsx';
import Badge, { StatusBadge } from '../common/Badge.jsx';
import RankFrame from '../ranking/RankFrame.jsx';
import TeamCrest from '../team/TeamCrest.jsx';
import { ChampionLine } from './ChampionBanner.jsx';

const dateRange = (tournament) => formatDateRange(tournament.startDate, tournament.endDate);
const place = (item) => [item.venue, item.city].filter(Boolean).join(', ');

// The mat's lines, drawn faintly across the band of a competition without a banner.
function CourtLines() {
  const { colors } = useTheme();
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      viewBox="0 0 360 96"
      preserveAspectRatio="none"
      fill="none"
      stroke={colors.onInk}
      strokeOpacity={0.12}
      strokeWidth={2}
    >
      <Rect x="12" y="10" width="336" height="76" rx="6" />
      <Path d="M180 10v76M110 10v76M250 10v76M66 10v76M294 10v76" />
    </Svg>
  );
}

export function TournamentCard({ tournament }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push(`/tournament/${tournament.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.9 : 1 },
      ]}
    >
      <View style={[styles.band, { backgroundColor: colors.ink }]}>
        {tournament.bannerUrl ? (
          <Image
            source={{ uri: sizedImage(tournament.bannerUrl, { width: IMAGE_WIDTH.card }) }}
            style={[StyleSheet.absoluteFill, styles.bannerImage]}
            // The one image in the app that is cropped: a letterboxed banner
            // left the card looking empty (the owner's decision, 2026-10-25).
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <CourtLines />
        )}
        <StatusBadge status={tournament.status} style={styles.bandBadge} />
      </View>
      <View style={styles.body}>
        {tournament.season ? (
          <AppText variant="label" tone="muted">
            {tournament.season}
          </AppText>
        ) : null}
        <AppText variant="title" display numberOfLines={2}>
          {tournament.name}
        </AppText>
        {/* A finished tournament leads with its winner — the one thing
            somebody scanning the list is looking for. */}
        <ChampionLine champion={tournament.champion} />
        <AppText variant="small" tone="muted">
          {dateRange(tournament)}
        </AppText>
        {place(tournament) ? (
          <AppText variant="small" tone="muted" numberOfLines={1}>
            {place(tournament)}
          </AppText>
        ) : null}
        <AppText variant="small" tone="muted">
          {tournament.maxTeams
            ? t('tournament.teamsOfMax', { count: tournament.teamsCount, max: tournament.maxTeams })
            : t('tournament.teamsCount', { count: tournament.teamsCount })}
        </AppText>
      </View>
    </Pressable>
  );
}

export function TournamentHero({ tournament, actions }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.hero, { backgroundColor: colors.ink }]}>
      {tournament.bannerUrl ? (
        <Image
          source={{ uri: sizedImage(tournament.bannerUrl, { width: IMAGE_WIDTH.hero }) }}
          style={[StyleSheet.absoluteFill, styles.heroImage]}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
      <View style={styles.heroBadges}>
        <StatusBadge status={tournament.status} />
        <Badge tone="ink">{t(`tournament.format.${tournament.format}`)}</Badge>
        {tournament.season ? <Badge tone="ink">{tournament.season}</Badge> : null}
      </View>
      <AppText variant="heading" tone="onInk" accessibilityRole="header">
        {tournament.name}
      </AppText>
      <AppText variant="small" tone="onInk">
        {dateRange(tournament)}
      </AppText>
      {place(tournament) ? (
        <AppText variant="small" tone="onInk">
          {place(tournament)}
        </AppText>
      ) : null}
      {tournament.prizePool ? (
        <AppText variant="small" tone="onInk">
          {t('tournament.prizePoolValue', { value: tournament.prizePool })}
        </AppText>
      ) : null}
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

// The medal rule itself is in utils/medals.js, so this badge and every
// leaderboard that draws a row around it agree on what rank 1–3 looks like.
export function RankBadge({ rank }) {
  const { colors } = useTheme();
  const tone = rankTone(rank, colors);
  return (
    <View style={[styles.rank, { backgroundColor: tone.badge, borderColor: tone.rim }]}>
      <AppText variant="small" weight="bold" tone={tone.badgeTone}>
        {rank}
      </AppText>
    </View>
  );
}

// A team's latest results as small coloured circles, newest first — the web
// table's Form column, set under the team's name because a phone has no room
// for a column of its own. Read out as part of the row's description.
const FORM_TONES = Object.freeze({ win: 'success', loss: 'live', tie: 'surface2' });

function FormChips({ form }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!form?.length) return null;
  return (
    <View style={styles.form} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {form.map((result, index) => (
        <View key={index} style={[styles.formChip, { backgroundColor: colors[FORM_TONES[result] ?? 'surface2'] }]}>
          <AppText style={styles.formLetter} tone={result === 'win' || result === 'loss' ? 'onLive' : 'muted'}>
            {t(`team.formLetter.${result}`)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const formDescription = (t, form) =>
  form?.length
    ? `, ${t('standings.formLabel', { results: form.map((result) => t(`team.formLetter.${result}`)).join(', ') })}`
    : '';

// Points table: # · team (with its form under the name) · P W L T · points (the
// score difference is in each row's accessible description, as the web hides it
// on phones).
// The champion of a completed tournament (`championId`) wears a WINNER badge
// under its name — the final decides it, so it need not be the table's first.
//
// The four number columns, the rank and the points take some 232 dp between
// them, which on a narrow screen (a small phone, or a large display size) left
// the team a crest and no name. Below COMPACT_BELOW the counts move to a line
// of their own under the name instead (owner, 2026-12-22).
const COMPACT_BELOW = 380;

export function StandingsTable({ rows, championId }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const compact = useWindowDimensions().width < COMPACT_BELOW;
  const cols = [
    ['played', 'P'],
    ['won', 'W'],
    ['lost', 'L'],
    ['tied', 'T'],
  ];
  const numberCells = compact ? [] : cols;
  return (
    <View style={[styles.table, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.tr, { backgroundColor: colors.surface2 }]}>
        <AppText variant="label" tone="muted" style={styles.rankCol}>
          #
        </AppText>
        <AppText variant="label" tone="muted" style={styles.flex}>
          {t('standings.team')}
        </AppText>
        {numberCells.map(([key, short]) => (
          <AppText
            key={key}
            variant="label"
            tone="muted"
            style={styles.num}
            accessibilityLabel={t(`standings.${key}`)}
          >
            {short}
          </AppText>
        ))}
        <AppText variant="label" tone="muted" style={styles.pts}>
          {t('standings.points')}
        </AppText>
      </View>
      {rows.map((row) => (
        <Pressable
          key={row.team.id}
          onPress={() => router.push(`/team/${row.team.id}`)}
          accessibilityRole="button"
          accessibilityLabel={`${row.rank}. ${row.team.name}: ${t('standings.played')} ${row.played}, ${t('standings.won')} ${row.won}, ${t('standings.lost')} ${row.lost}, ${t('standings.tied')} ${row.tied}, ${t('standings.scoreDiff')} ${row.scoreDiff}, ${t('stats.points')} ${row.points}${row.team.id === championId ? `, ${t('standings.winner')}` : ''}${formDescription(t, row.form)}`}
          style={[
            styles.trBlock,
            { borderTopColor: colors.border, backgroundColor: rankTone(row.rank, colors).row },
            styles.rowBorder,
          ]}
        >
          <View style={styles.trLine}>
            <View style={styles.rankCol}>
              <RankBadge rank={row.rank} />
            </View>
            <View style={[styles.flex, styles.teamCell]}>
              {/* A plain crest: the podium frame is the players' alone, and the
                  rank badge already carries the medal (owner, 2026-12-22). */}
              <TeamCrest team={row.team} size="xs" />
              <View style={styles.flex}>
                <AppText weight="bold" numberOfLines={1}>
                  {row.team.shortName ?? row.team.name}
                </AppText>
                {/* The full name, small, under the short one (owner, 2026-12-22). */}
                {row.team.shortName && row.team.shortName !== row.team.name ? (
                  <AppText variant="small" tone="muted" numberOfLines={1}>
                    {row.team.name}
                  </AppText>
                ) : null}
                {row.team.id === championId ? (
                  <View style={[styles.winner, { backgroundColor: colors.brandBtn }]}>
                    <Ionicons name="trophy" size={12} color={colors.onBrand} />
                    <AppText variant="label" weight="bold" style={{ color: colors.onBrand }}>
                      {t('standings.winner')}
                    </AppText>
                  </View>
                ) : null}
              </View>
            </View>
            {numberCells.map(([key]) => (
              <AppText key={key} style={styles.num}>
                {row[key]}
              </AppText>
            ))}
            <AppText variant="score" numberOfLines={1} style={styles.pts}>
              {row.points}
            </AppText>
          </View>
          {compact ? (
            <AppText variant="small" tone="muted" style={styles.underRank}>
              {cols.map(([key, short]) => `${short} ${row[key]}`).join(' · ')}
            </AppText>
          ) : null}
          {/* The form gets a line of its own, under the crest and the name: in
              the name's column, five chips were wider than a phone leaves it
              and ran over P and W (owner, 2026-12-22). */}
          <FormChips form={row.form} />
        </Pressable>
      ))}
    </View>
  );
}

// Rows follow the design rule in utils/medals.js: top 3 get a medal and their
// own tint, ranks 4–10 a highlighted band, the rest are plain.
export function LeaderboardList({ entries, category, compact = false }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const rate = category === 'best_defender' ? 'tackleSuccessRate' : 'raidSuccessRate';
  return (
    <View style={[styles.table, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {entries.map((entry, index) => {
        // The player's own city, when their profile gives one.
        const city = locationLabel(entry.player?.location);
        return (
          <Pressable
            key={entry.player.id}
            onPress={() => router.push(`/player/${entry.player.id}`)}
            accessibilityRole="button"
            style={[
              styles.leader,
              index > 0 && [styles.rowBorder, { borderTopColor: colors.border }],
              { backgroundColor: rankTone(entry.rank, colors).row },
            ]}
          >
            {/* The podium keeps its number too, so the list reads 1, 2, 3, 4 …
                down one column (owner, 2026-12-22). */}
            <RankBadge rank={entry.rank} />
            {medalOf(entry.rank) ? (
              <RankFrame
                rank={entry.rank}
                src={entry.player.photoUrl}
                name={entry.player.name}
                size={compact ? 64 : 76}
              />
            ) : (
              <Avatar
                src={entry.player.photoUrl}
                name={entry.player.name}
                size={compact ? 'sm' : 'md'}
                ring={rankRing(entry.rank)}
              />
            )}
            <View style={styles.flex}>
              <AppText weight="semibold" numberOfLines={1}>
                {entry.player.name}
              </AppText>
              <AppText variant="small" tone="muted" numberOfLines={1}>
                {entry.team?.name ?? t('player.freeAgent')}
                {city ? ` · ${city}` : ''}
                {compact
                  ? ''
                  : ` · ${t('stats.matchesCount', { count: entry.matches })} · ${formatPercent(entry.metrics?.[rate])}`}
              </AppText>
            </View>
            <View style={styles.scoreCol}>
              <AppText variant="score">{formatNumber(entry.score)}</AppText>
              <AppText variant="label" tone="muted">
                {t(`rankings.scoreLabel.${category}`)}
              </AppText>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderWidth: 1, borderRadius: RADII.xxl, overflow: 'hidden' },
  bannerImage: { opacity: 0.8 },
  heroImage: { opacity: 0.3 },
  band: { height: 96, justifyContent: 'flex-start', padding: SPACING.md },
  bandBadge: { zIndex: 1 },
  body: { padding: SPACING.lg, gap: 4 },
  hero: { borderRadius: RADII.xxl, padding: SPACING.lg, gap: SPACING.sm, overflow: 'hidden' },
  heroBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: SPACING.sm },
  // The rim is what makes a medal read as a medal rather than a coloured dot.
  rank: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  table: { borderWidth: 1, borderRadius: RADII.xxl, overflow: 'hidden' },
  tr: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    gap: SPACING.sm,
    minHeight: 52,
  },
  trBlock: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.md },
  trLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 28 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth },
  rankCol: { width: 34 },
  teamCell: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  winner: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 1,
    marginVertical: 2,
  },
  num: { width: 26, textAlign: 'center' },
  pts: { width: 46, textAlign: 'right' },
  // Lined up under the crest: past the rank column and its gap.
  form: { flexDirection: 'row', gap: 3, marginTop: 6, marginLeft: 34 + SPACING.sm },
  underRank: { marginTop: 4, marginLeft: 34 + SPACING.sm },
  formChip: { width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  formLetter: { fontSize: 9, lineHeight: 11, fontWeight: '700' },
  leader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
  },
  scoreCol: { alignItems: 'flex-end' },
});
