// The rows KhelScore Control lists its matches and tournaments in. A row is a
// button: a match opens its console (or its pre-match screen), a tournament its
// own page.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { RADII, SPACING } from '../../../theme/tokens.js';
import { useTheme } from '../../../theme/useTheme.js';
import { formatDate, formatDateTime } from '../../../utils/format.js';
import AppText from '../../common/AppText.jsx';

function Row({ onPress, title, lines, status, live = false }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.text}>
        <AppText numberOfLines={1} weight="bold">
          {title}
        </AppText>
        {lines.filter(Boolean).map((line) => (
          <AppText key={line} tone="muted" variant="small" numberOfLines={1}>
            {line}
          </AppText>
        ))}
      </View>
      <AppText variant="label" tone={live ? 'live' : 'muted'}>
        {status}
      </AppText>
    </Pressable>
  );
}

export function MatchRow({ match }) {
  const { t } = useTranslation();
  const router = useRouter();
  const teams = `${match.teamA?.shortName ?? match.teamA?.name ?? '—'} ${t('match.vs')} ${
    match.teamB?.shortName ?? match.teamB?.name ?? '—'
  }`;
  const score =
    match.status === 'upcoming' ? '' : ` · ${match.teamAScore ?? 0}–${match.teamBScore ?? 0}`;
  return (
    <Row
      onPress={() => router.push(`/match/${match.id}`)}
      title={`${teams}${score}`}
      lines={[match.tournament?.name, formatDateTime(match.scheduledAt)]}
      status={t(`status.${match.status}`)}
      live={match.status === 'live'}
    />
  );
}

export function TournamentRow({ tournament }) {
  const { t } = useTranslation();
  const router = useRouter();
  const dates = [tournament.startDate, tournament.endDate]
    .filter(Boolean)
    .map(formatDate)
    .join(' – ');
  return (
    <Row
      onPress={() => router.push(`/tournament/${tournament.id}`)}
      title={tournament.name}
      lines={[dates, tournament.city]}
      status={t(`status.${tournament.status}`)}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
});
