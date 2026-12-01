// Adapted from MatchCard in frontend/src/components/match/MatchBits.jsx: every
// status, team crests, and the running clock ticked against the match's own
// half length (B8: summaries carry `rules`).
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { MATCH_STATUS } from '../../utils/constants.js';
import { formatDateTime } from '../../utils/format.js';
import { roundName, roundTone } from '../../utils/rounds.js';
import AppText from '../common/AppText.jsx';
import Badge, { StatusBadge } from '../common/Badge.jsx';
import TeamCrest from '../team/TeamCrest.jsx';
import MatchClock from './MatchClock.jsx';
import MatchFog from './MatchFog.jsx';
import { WinMargin } from './MatchResult.jsx';

const DEFAULT_HALF_SECONDS = 20 * 60;

// When a completed match was played. The footer's left slot always answers
// "when": the running clock while a match is live, kick-off while it is
// upcoming, and this once it is over — where the badge above already says
// "Completed", so the slot is not spent repeating it. A match completed without
// ever being started (the lifecycle job) has no end, and falls back to kick-off.
export const playedAt = (match) => match.endedAt ?? match.scheduledAt;

export function phaseKey(phase) {
  if (!phase) return null;
  return phase === 'first_half' || phase === 'second_half' ? 'phase.half' : `phase.${phase}`;
}

// Length of the half being played, from the match's rules (a summary from an
// older server has none: the default then applies, as before).
export function halfSecondsOf(match) {
  const rules = match.rules ?? match.live?.rules;
  const seconds =
    match.half === 2 ? rules?.secondHalfDurationSeconds : rules?.firstHalfDurationSeconds;
  return seconds ?? DEFAULT_HALF_SECONDS;
}

export function MatchStatusBadge({ match }) {
  const { t } = useTranslation();
  return match.status === MATCH_STATUS.LIVE ? (
    <Badge tone="live">{t('match.live')}</Badge>
  ) : (
    <StatusBadge status={match.status} />
  );
}

function ScoreLine({ team, score, showScore, winner }) {
  return (
    <View style={styles.scoreLine}>
      <TeamCrest team={team} size="sm" />
      <AppText weight={winner ? 'bold' : 'semibold'} numberOfLines={1} style={styles.flex}>
        {team?.name}
      </AppText>
      {showScore ? (
        <AppText variant="score" tone={winner ? 'text' : 'muted'}>
          {score}
        </AppText>
      ) : null}
    </View>
  );
}

function Footer({ match }) {
  const { t } = useTranslation();
  if (match.status === MATCH_STATUS.LIVE) {
    const phase = phaseKey(match.phase);
    return (
      <View style={styles.footerRow}>
        {phase ? (
          <AppText variant="small" tone="muted">
            {t(phase, { half: match.half })}
          </AppText>
        ) : null}
        {match.clock ? <MatchClock clock={match.clock} halfSeconds={halfSecondsOf(match)} /> : null}
      </View>
    );
  }
  if (match.status === MATCH_STATUS.COMPLETED) {
    const when = formatDateTime(playedAt(match));
    return (
      <AppText variant="small" tone="muted">
        {match.isTie ? `${t('match.tie')} · ${when}` : when}
      </AppText>
    );
  }
  return (
    <AppText variant="small" tone="muted">
      {formatDateTime(match.scheduledAt)}
    </AppText>
  );
}

export default function MatchCard({ match }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const live = match.status === MATCH_STATUS.LIVE;
  const completed = match.status === MATCH_STATUS.COMPLETED;
  const showScore = live || completed;
  // A knockout round gets its own colour; a live match still leads with LIVE.
  const tone = roundTone(match.round, colors);
  const round = roundName(match, t);
  return (
    <Pressable
      onPress={() => router.push(`/match/${match.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: live ? colors.liveBorder : (tone?.border ?? colors.border),
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <MatchFog teamA={match.teamA} teamB={match.teamB} />
      <View style={styles.header}>
        <AppText variant="label" tone="muted" numberOfLines={1} style={styles.flex}>
          {match.tournament?.name ?? t('match.friendly')}
        </AppText>
        <MatchStatusBadge match={match} />
      </View>
      {round ? (
        <AppText
          variant="label"
          numberOfLines={1}
          style={tone ? { color: tone.color } : undefined}
          tone={tone ? undefined : 'muted'}
        >
          {round.toUpperCase()}
        </AppText>
      ) : null}
      <ScoreLine
        team={match.teamA}
        score={match.teamAScore}
        showScore={showScore}
        winner={completed && match.winner === match.teamA?.id}
      />
      <ScoreLine
        team={match.teamB}
        score={match.teamBScore}
        showScore={showScore}
        winner={completed && match.winner === match.teamB?.id}
      />
      <WinMargin match={match} />
      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <Footer match={match} />
        {match.venue ? (
          <AppText variant="small" tone="muted" numberOfLines={1} style={styles.venue}>
            {match.venue}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: RADII.xxl, padding: SPACING.lg, gap: SPACING.sm, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
  scoreLine: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: SPACING.sm,
    marginTop: SPACING.xs,
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  venue: { flexShrink: 1, textAlign: 'right' },
});
