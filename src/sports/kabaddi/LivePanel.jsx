// Kabaddi's part of the live scoreboard: who is on court, who raids next (and
// whether it is do-or-die), and who is raiding. Adapted from CourtStrip in
// frontend/src/components/match/MatchBits.jsx and ViewerRaidStatus in
// frontend/src/components/live/RaidStatus.jsx.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import AppText from '../../components/common/AppText.jsx';
import { RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { KABADDI } from '../../utils/constants.js';
import { nextRaidSide } from './commentary.js';

const DOT = 10;

// Seven slots per side: filled while on court, hollow while out.
function CourtStrip({ team, onCourt, out, align }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const slots = Math.max(onCourt + out, KABADDI.playersOnCourt);
  return (
    <View
      style={[styles.strip, align === 'right' && styles.right]}
      accessible
      accessibilityLabel={t('live.onCourtCount', { team, count: onCourt })}
    >
      {Array.from({ length: slots }, (_, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            i < onCourt
              ? { backgroundColor: colors.brand }
              : { borderWidth: 1, borderColor: colors.onInk, opacity: 0.4 },
          ]}
        />
      ))}
    </View>
  );
}

// Who is raiding. It stays on the board for the whole live match (owner,
// 2026-12-07) and counts no seconds — "SONA is raiding", nothing more (owner,
// the same day) — so no timer runs for it.
function RaidStatus({ currentRaid, directory, doOrDie }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const label = currentRaid
    ? t('live.raiding', { player: directory.playerName(currentRaid.raider) })
    : t('live.raidWaiting');
  return (
    <View style={[styles.raid, { backgroundColor: colors.ink2 }]} testID="raid-status">
      <AppText weight="semibold" tone="onInk" numberOfLines={1} style={!currentRaid && styles.idle}>
        {label}
        {doOrDie ? ` · ${t('live.doOrDie')}` : ''}
      </AppText>
    </View>
  );
}

// "Next" is the raid after the one being played (nextRaidSide); the raid on
// now carries its own do-or-die in the raiding line.
export default function LivePanel({ match, live, directory }) {
  const { t } = useTranslation();
  const next = nextRaidSide(live);
  const current = live.currentRaid;
  return (
    <View style={styles.panel}>
      <View style={styles.row}>
        <CourtStrip
          team={match.teamA?.name}
          onCourt={live.teams.A.onCourt.length}
          out={live.teams.A.out.length}
        />
        <AppText variant="small" weight="semibold" tone="onInk" style={styles.next}>
          {t('live.nextRaid', { team: directory.teamShort(next) })}
          {live.teams[next]?.doOrDieNext ? ` · ${t('live.doOrDie')}` : ''}
        </AppText>
        <CourtStrip
          team={match.teamB?.name}
          onCourt={live.teams.B.onCourt.length}
          out={live.teams.B.out.length}
          align="right"
        />
      </View>
      <RaidStatus
        currentRaid={current}
        directory={directory}
        doOrDie={Boolean(current && live.teams[current.team]?.doOrDieNext)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: SPACING.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  strip: { flexDirection: 'row', gap: 3, flexWrap: 'wrap', maxWidth: 90 },
  right: { justifyContent: 'flex-end' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  next: { flex: 1, textAlign: 'center' },
  raid: { borderRadius: RADII.md, padding: SPACING.md },
  idle: { opacity: 0.6 },
});
