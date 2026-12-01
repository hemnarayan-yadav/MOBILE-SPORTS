// Adapted from frontend/src/components/match/PlayerBoard.jsx — every player of
// a match with their points, one team at a time (two tabs), and under an arrow
// beside each one what they did in this match: their points by kind, their
// raids (with the order they came in) and their tackles. Read from
// `match.live`, so a live match's board moves with it. The sport's own reading
// of the raid log comes from getSportUI(match.sport).
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Text as SvgText } from 'react-native-svg';
import { getSportUI } from '../../sports/index.js';
import { fontFamily } from '../../theme/fonts.js';
import { MIN_TOUCH, RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import AppText from '../common/AppText.jsx';
import Avatar from '../common/Avatar.jsx';
import SegmentedControl from '../common/SegmentedControl.jsx';
import TeamCrest from '../team/TeamCrest.jsx';

const SIDES = ['A', 'B'];
const CARD_RADIUS = 24;
const RING = 64;
const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const DOT = 10;
// Digits only, so Barlow whatever the language.
const DIGITS_FONT = fontFamily({ language: 'en', weight: 'bold', display: true });

// How each raid result is coloured — the rings and the sequence dots agree.
const RESULT_TOKEN = Object.freeze({ successful: 'success', unsuccessful: 'live', empty: 'muted' });

function Ring({ value, total, result, label }) {
  const { colors } = useTheme();
  const filled = total > 0 ? (value / total) * RING_CIRCUMFERENCE : 0;
  return (
    <View style={styles.ringCell} accessible accessibilityRole="image" accessibilityLabel={`${label}: ${value}`}>
      <Svg width={RING} height={RING} viewBox="0 0 64 64">
        <Circle cx="32" cy="32" r={RING_RADIUS} fill="none" stroke={colors.surface2} strokeWidth={6} />
        {filled > 0 ? (
          <Circle
            cx="32"
            cy="32"
            r={RING_RADIUS}
            fill="none"
            stroke={colors[RESULT_TOKEN[result]]}
            strokeWidth={6}
            strokeLinecap="round"
            strokeDasharray={`${filled} ${RING_CIRCUMFERENCE}`}
            transform="rotate(-90 32 32)"
          />
        ) : null}
        <SvgText x="32" y="39" textAnchor="middle" fontSize="20" fontFamily={DIGITS_FONT} fill={colors.text}>
          {String(value)}
        </SvgText>
      </Svg>
      <AppText variant="small" tone="muted" style={styles.center}>
        {label}
      </AppText>
    </View>
  );
}

function NumberCells({ items }) {
  return (
    <View style={styles.numbers}>
      {items.map(([label, value]) => (
        <View key={label} style={styles.numberCell}>
          <AppText display weight="bold" style={styles.number}>
            {value}
          </AppText>
          <AppText variant="small" tone="muted" style={styles.center}>
            {label}
          </AppText>
        </View>
      ))}
    </View>
  );
}

function RaidSequence({ sequence }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (sequence.length === 0) return null;
  return (
    <View
      style={[styles.sequence, { backgroundColor: colors.surface }]}
      accessible
      accessibilityLabel={`${t('match.raidSequence')}: ${sequence.map((result) => t(`match.raidResult.${result}`)).join(', ')}`}
    >
      <AppText variant="label">{t('match.raidSequence')}</AppText>
      <View style={styles.dots}>
        {sequence.map((result, index) => (
          // A raid's place in the order is what it is; it never moves.
          <View key={index} style={[styles.dot, { backgroundColor: colors[RESULT_TOKEN[result]] }]} />
        ))}
      </View>
    </View>
  );
}

// A defender's tackles, as their raids are shown: an attempt that failed is one
// the raider touched them in, which is also what their tackle success counts.
const tackleAttempts = (stats) => stats.successfulTackles + stats.timesTouchedOut;

function PlayerBreakdown({ playerId, stats, sequence }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const tackles = tackleAttempts(stats);
  return (
    <View style={[styles.breakdown, { backgroundColor: colors.surface2 }]}>
      <NumberCells
        items={[
          [t('stats.totalPoints'), stats.totalPoints],
          [t('stats.touchPoints'), stats.touchPoints],
          [t('stats.bonusPoints'), stats.bonusPoints],
          [t('stats.tacklePoints'), stats.tacklePoints],
        ]}
      />
      <View style={[styles.block, { borderTopColor: colors.border }]}>
        <AppText display weight="bold" style={styles.blockTitle}>
          {t('match.raidsTotal', { count: stats.raids })}
        </AppText>
        <View style={styles.rings}>
          <Ring value={stats.successfulRaids} total={stats.raids} result="successful" label={t('stats.successfulRaids')} />
          <Ring
            value={stats.unsuccessfulRaids}
            total={stats.raids}
            result="unsuccessful"
            label={t('stats.unsuccessfulRaids')}
          />
          <Ring value={stats.emptyRaids} total={stats.raids} result="empty" label={t('stats.emptyRaids')} />
        </View>
        <RaidSequence sequence={sequence} />
        <AppText variant="small" tone="muted" style={styles.center}>
          {`${t('stats.superRaids')}: ${stats.superRaids} · ${t('stats.doOrDieRaids')}: ${stats.doOrDieRaids}`}
        </AppText>
      </View>
      <View style={[styles.block, { borderTopColor: colors.border }]}>
        <AppText display weight="bold" style={styles.blockTitle}>
          {t('match.tacklesTotal', { count: tackles })}
        </AppText>
        {/* Tackle points are already in the row above. */}
        <View style={styles.rings}>
          <Ring
            value={stats.successfulTackles}
            total={tackles}
            result="successful"
            label={t('stats.successfulTackles')}
          />
          <Ring
            value={stats.timesTouchedOut}
            total={tackles}
            result="unsuccessful"
            label={t('stats.unsuccessfulTackles')}
          />
        </View>
        <AppText variant="small" tone="muted" style={styles.center}>
          {`${t('stats.superTackles')}: ${stats.superTackles}`}
        </AppText>
      </View>
      <Pressable
        onPress={() => router.push(`/player/${playerId}`)}
        accessibilityRole="link"
        style={styles.profileLink}
      >
        <AppText weight="semibold" tone="brandStrong">
          {`${t('match.playerProfile')} ›`}
        </AppText>
      </Pressable>
    </View>
  );
}

function PlayerRow({ match, row, directory }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const { playerId, stats, entry } = row;
  const name = directory.playerName(playerId);
  const sport = getSportUI(match.sport);
  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <Pressable
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.rowButton}
      >
        <Avatar src={entry?.player.photoUrl} name={name} size="md" />
        <View style={styles.flex}>
          <AppText weight="semibold" numberOfLines={1}>
            {entry?.isMatchCaptain ? `${name} (C)` : name}
          </AppText>
          {entry?.playingRole ? (
            <AppText variant="small" tone="muted">
              {t(`playingRole.${entry.playingRole}`)}
            </AppText>
          ) : null}
        </View>
        <AppText variant="score">{stats.totalPoints}</AppText>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
      </Pressable>
      {open ? (
        <PlayerBreakdown playerId={playerId} stats={stats} sequence={sport.raidSequence(match.live, playerId)} />
      ) : null}
    </View>
  );
}

function TeamPlayers({ match, side, directory }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { starters, others } = getSportUI(match.sport).sidePlayers(match, side);
  const team = side === 'A' ? match.teamA : match.teamB;
  const group = (titleKey, rows) =>
    rows.length > 0 ? (
      <View>
        {titleKey ? (
          <AppText variant="label" tone="muted" style={styles.groupTitle}>
            {t(titleKey)}
          </AppText>
        ) : null}
        {rows.map((row) => (
          <PlayerRow key={row.playerId} match={match} row={row} directory={directory} />
        ))}
      </View>
    ) : null;
  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface }]}
      accessibilityLabel={t('match.teamPlayers', { team: directory.teamName(side) })}
    >
      <View style={styles.teamTitle}>
        <TeamCrest team={team} size="xs" />
        <AppText weight="bold">{directory.teamName(side)}</AppText>
      </View>
      {starters.length + others.length === 0 ? <AppText tone="muted">{t('match.noPointsYet')}</AppText> : null}
      {starters.length > 0 ? (
        <>
          {group('match.startingSeven', starters)}
          {group('match.substitutes', others)}
        </>
      ) : (
        group(null, others)
      )}
    </View>
  );
}

export default function PlayerBoard({ match, directory }) {
  const { t } = useTranslation();
  const [side, setSide] = useState('A');
  return (
    <View style={styles.board}>
      <SegmentedControl
        label={t('match.sections')}
        value={side}
        onChange={setSide}
        options={SIDES.map((value) => ({ value, label: directory.teamName(value) }))}
      />
      <TeamPlayers match={match} side={side} directory={directory} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  board: { gap: SPACING.md },
  card: { borderRadius: CARD_RADIUS, padding: SPACING.lg, gap: SPACING.xs },
  teamTitle: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  groupTitle: { marginTop: SPACING.md, marginBottom: SPACING.xs },
  row: { borderBottomWidth: StyleSheet.hairlineWidth },
  rowButton: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: MIN_TOUCH + 12 },
  breakdown: { borderRadius: 16, padding: SPACING.lg, gap: SPACING.md, marginBottom: SPACING.md },
  numbers: { flexDirection: 'row', gap: SPACING.sm },
  numberCell: { flex: 1, alignItems: 'center' },
  number: { fontSize: 24, lineHeight: 28 },
  block: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: SPACING.md, gap: SPACING.md },
  blockTitle: { fontSize: 18, lineHeight: 22, textAlign: 'center' },
  rings: { flexDirection: 'row' },
  ringCell: { flex: 1, alignItems: 'center', gap: SPACING.xs },
  sequence: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  dots: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  profileLink: { minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
