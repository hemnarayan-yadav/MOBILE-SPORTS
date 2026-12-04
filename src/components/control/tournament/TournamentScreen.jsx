// One tournament, as its organiser runs it from the ground: where it stands
// (and the next steps of its lifecycle the server allows), its teams (each of
// which can be taken back out), its matches, and the ways to add them —
// existing teams, a new team, a match. A finished tournament can no longer
// change, so it offers none of those, and a draft cannot hold a match yet, so
// it offers no New match — as on the website.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { organiserApi } from '../../../api/organiser.api.js';
import { qk } from '../../../api/queryKeys.js';
import { tournamentsApi } from '../../../api/tournaments.api.js';
import { SPACING } from '../../../theme/tokens.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import { APPROVED_TEAMS_PARAMS, TOURNAMENT_TRANSITIONS } from '../../../utils/constants.js';
import { formatDate } from '../../../utils/format.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';
import Screen from '../../common/Screen.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../common/States.jsx';
import { MatchRow } from '../home/Rows.jsx';
import TournamentTeams from './TournamentTeams.jsx';

// Paged, so the answer is `{ items, pagination }` (an unpaged request still gets
// the bare list an older app expects).
const TEAMS_PARAMS = { ...APPROVED_TEAMS_PARAMS, page: 1 };

// The server refuses every change to a tournament in these (TOURNAMENT_LOCKED).
const LOCKED_STATUSES = ['completed', 'cancelled'];

function Heading({ children }) {
  return (
    <AppText variant="label" tone="muted" style={styles.heading}>
      {children}
    </AppText>
  );
}

export default function TournamentScreen({ tournamentId }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const matchesParams = { tournament: tournamentId, order: 'asc', limit: 100 };

  const tournament = useQuery({
    queryKey: qk.tournaments.detail(tournamentId),
    queryFn: () => tournamentsApi.get(tournamentId),
  });
  const teams = useQuery({
    queryKey: qk.tournaments.teams(tournamentId, TEAMS_PARAMS),
    queryFn: () => tournamentsApi.teams(tournamentId, TEAMS_PARAMS),
  });
  const matches = useQuery({
    queryKey: qk.organiser.matches(matchesParams),
    queryFn: () => organiserApi.matches(matchesParams),
  });
  const status = useMutation({
    mutationFn: (next) => organiserApi.setTournamentStatus(tournamentId, next),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tournaments'] }),
  });

  if (tournament.isPending) {
    return (
      <Screen title={t('app.control.tournaments')}>
        <LoadingState />
      </Screen>
    );
  }
  if (tournament.isError) {
    return (
      <Screen title={t('app.control.tournaments')}>
        <ErrorState error={tournament.error} onRetry={tournament.refetch} />
      </Screen>
    );
  }

  const item = tournament.data;
  const dates = [item.startDate, item.endDate].filter(Boolean).map(formatDate).join(' – ');
  const nextSteps = TOURNAMENT_TRANSITIONS[item.status] ?? [];
  const teamList = teams.data?.items ?? [];
  const locked = LOCKED_STATUSES.includes(item.status);
  // The server schedules no match in a draft (TOURNAMENT_NOT_ACTIVE).
  const canAddMatch = !locked && item.status !== 'draft';

  return (
    <Screen title={item.name} subtitle={[dates, item.city].filter(Boolean).join(' · ')}>
      <View style={styles.body}>
        <AppText>{`${t('app.control.status')}: ${t(`status.${item.status}`)}`}</AppText>
        {nextSteps.length > 0 ? (
          <View style={styles.steps}>
            {nextSteps.map((next) => (
              <Button
                key={next}
                variant={next === 'cancelled' ? 'danger' : 'secondary'}
                onPress={() => status.mutate(next)}
                loading={status.isPending && status.variables === next}
                disabled={status.isPending}
              >
                {t(`status.${next}`)}
              </Button>
            ))}
          </View>
        ) : null}
        {status.isError ? <AppText tone="danger">{apiErrorText(t, status.error)}</AppText> : null}

        <Heading>{`${t('app.control.teams')} · ${teamList.length}`}</Heading>
        {teams.isPending ? <LoadingState /> : null}
        <TournamentTeams tournamentId={tournamentId} locked={locked} registrations={teamList} />
        {locked ? null : (
          <>
            <Button
              variant="secondary"
              onPress={() => router.push(`/tournament/${tournamentId}/add-teams`)}
            >
              {t('app.control.addTeams')}
            </Button>
            <Button
              variant="secondary"
              onPress={() => router.push(`/tournament/${tournamentId}/new-team`)}
            >
              {t('app.control.newTeam')}
            </Button>
          </>
        )}

        <Heading>{t('app.control.matches')}</Heading>
        {canAddMatch ? (
          <Button
            onPress={() => router.push(`/match/new?tournament=${tournamentId}`)}
            disabled={teamList.length < 2}
          >
            {t('app.control.newMatch')}
          </Button>
        ) : null}
        {matches.isError ? <ErrorState error={matches.error} onRetry={matches.refetch} /> : null}
        {matches.data?.items?.length === 0 ? (
          <EmptyState title={t('app.control.noMatches')} />
        ) : null}
        {(matches.data?.items ?? []).map((match) => (
          <MatchRow key={match.id} match={match} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACING.sm },
  steps: { gap: SPACING.sm },
  heading: { marginTop: SPACING.md, textTransform: 'uppercase' },
});
