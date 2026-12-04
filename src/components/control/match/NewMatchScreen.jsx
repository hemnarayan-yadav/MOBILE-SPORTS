// A new match in a tournament: two of its teams, when, where, which round, and
// how long its two halves are (20 and 20 unless the organiser picks others).
// Created, it opens straight on its pre-match screen, where the toss and the
// lineups are set and the match is started.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { organiserApi } from '../../../api/organiser.api.js';
import { qk } from '../../../api/queryKeys.js';
import { tournamentsApi } from '../../../api/tournaments.api.js';
import { SPACING } from '../../../theme/tokens.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import { APPROVED_TEAMS_PARAMS } from '../../../utils/constants.js';
import { toISODate } from '../../../utils/dates.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';
import DateField from '../../common/DateField.jsx';
import Screen from '../../common/Screen.jsx';
import SelectSheetField from '../../common/SelectSheetField.jsx';
import { LoadingState } from '../../common/States.jsx';
import TextField from '../../common/TextField.jsx';
import HalfLengthFields from './HalfLengthFields.jsx';
import { DEFAULT_HALVES, halfRuleOverrides } from './halfLengths.js';

const TEAMS_PARAMS = { ...APPROVED_TEAMS_PARAMS, page: 1 };
const ROUNDS = ['league', 'knockout', 'quarter_final', 'semi_final', 'final', 'other'];
const SLOT_MINUTES = 15;
const DAY_MINUTES = 24 * 60;

const pad = (value) => String(value).padStart(2, '0');

// Every quarter of an hour of the day, as `HH:MM`.
export const TIME_SLOTS = Array.from({ length: DAY_MINUTES / SLOT_MINUTES }, (_, index) => {
  const minutes = index * SLOT_MINUTES;
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
});

/** A local date (`YYYY-MM-DD`) and time (`HH:MM`) as the instant the API stores. */
export function scheduledAt(date, time) {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes).toISOString();
}

export default function NewMatchScreen({ tournamentId }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const tournament = useQuery({
    queryKey: qk.tournaments.detail(tournamentId),
    queryFn: () => tournamentsApi.get(tournamentId),
  });
  const teams = useQuery({
    queryKey: qk.tournaments.teams(tournamentId, TEAMS_PARAMS),
    queryFn: () => tournamentsApi.teams(tournamentId, TEAMS_PARAMS),
  });
  const [form, setForm] = useState({
    teamA: '',
    teamB: '',
    date: toISODate(new Date()),
    time: '',
    venue: null,
    round: '',
    roundLabel: '',
    halves: DEFAULT_HALVES,
  });
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));
  // The tournament's venue until the organiser types another.
  const venue = form.venue ?? tournament.data?.venue ?? '';

  const teamOptions = useMemo(
    () =>
      (teams.data?.items ?? []).map((entry) => ({ value: entry.team.id, label: entry.team.name })),
    [teams.data],
  );
  const create = useMutation({
    mutationFn: () =>
      organiserApi.createMatch({
        tournament: tournamentId,
        teamA: form.teamA,
        teamB: form.teamB,
        scheduledAt: scheduledAt(form.date, form.time),
        ...(venue.trim() && { venue: venue.trim() }),
        ...(form.round && { round: form.round }),
        ...(form.round === 'other' && { roundLabel: form.roundLabel.trim() }),
        ruleOverrides: halfRuleOverrides(form.halves),
      }),
    onSuccess: async (match) => {
      await queryClient.invalidateQueries({ queryKey: ['matches'] });
      router.replace(`/match/${match.id}`);
    },
  });

  const ready =
    form.teamA &&
    form.teamB &&
    form.teamA !== form.teamB &&
    form.date &&
    form.time &&
    (form.round !== 'other' || form.roundLabel.trim().length > 0);

  return (
    <Screen title={t('app.control.newMatch')} subtitle={tournament.data?.name}>
      {teams.isPending ? (
        <LoadingState />
      ) : (
        <View style={styles.form}>
          <SelectSheetField
            label={t('match.teamA')}
            value={form.teamA}
            options={teamOptions.filter((option) => option.value !== form.teamB)}
            onChange={set('teamA')}
          />
          <SelectSheetField
            label={t('match.teamB')}
            value={form.teamB}
            options={teamOptions.filter((option) => option.value !== form.teamA)}
            onChange={set('teamB')}
          />
          <DateField
            label={t('app.control.date')}
            value={form.date}
            onChange={set('date')}
            clearable={false}
          />
          <SelectSheetField
            label={t('app.control.time')}
            value={form.time}
            options={TIME_SLOTS.map((slot) => ({ value: slot, label: slot }))}
            onChange={set('time')}
          />
          <TextField label={t('match.venue')} value={venue} onChangeText={set('venue')} />
          <SelectSheetField
            label={t('match.round')}
            value={form.round}
            placeholder={t('match.roundPlaceholder')}
            options={ROUNDS.map((round) => ({ value: round, label: t(`round.${round}`) }))}
            onChange={set('round')}
          />
          {form.round === 'other' ? (
            <TextField
              label={t('app.control.roundName')}
              value={form.roundLabel}
              onChangeText={set('roundLabel')}
            />
          ) : null}
          <HalfLengthFields value={form.halves} onChange={set('halves')} />
          {create.isError ? <AppText tone="danger">{apiErrorText(t, create.error)}</AppText> : null}
          <Button onPress={() => create.mutate()} disabled={!ready} loading={create.isPending}>
            {t('app.control.createMatch')}
          </Button>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.md },
});
