// Toss and lineups, before a match starts — KhelScore Control's counterpart of
// the website's setup page (frontend/src/pages/dashboard/manager/MatchSetup.jsx),
// with the same rules (lineup.js): tap a player once for the starting seven,
// again for a substitute, once more to take him out; a player can be fielded by
// one side only. Saving goes back to the match, whose checklist then reads it.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { matchesApi } from '../../../api/matches.api.js';
import { qk } from '../../../api/queryKeys.js';
import { teamsApi } from '../../../api/teams.api.js';
import { RADII, SPACING } from '../../../theme/tokens.js';
import { useTheme } from '../../../theme/useTheme.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import { KABADDI } from '../../../utils/constants.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';
import Screen from '../../common/Screen.jsx';
import SegmentedControl from '../../common/SegmentedControl.jsx';
import SelectSheetField from '../../common/SelectSheetField.jsx';
import { cycle, initialSides, pickedIds, setupPayload, setupReady } from './lineup.js';

function PlayerRow({ member, state, taken, onPress }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const border =
    state === 'starting' ? colors.brand : state === 'substitute' ? colors.info : colors.border;
  const note = taken
    ? t('setup.playingForOther')
    : state
      ? t(`setup.${state}`)
      : t(`playingRole.${member.playingRole}`);
  return (
    <Pressable
      onPress={onPress}
      disabled={taken}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(state), disabled: taken }}
      style={[styles.row, { borderColor: border, opacity: taken ? 0.5 : 1 }]}
    >
      <View style={[styles.jersey, { backgroundColor: colors.ink }]}>
        <AppText style={{ color: colors.onInk }} display variant="title">
          {member.jerseyNumber ?? '–'}
        </AppText>
      </View>
      <View style={styles.rowText}>
        <AppText numberOfLines={1}>{member.player.name}</AppText>
        <AppText tone="muted" variant="small">
          {note}
        </AppText>
      </View>
    </Pressable>
  );
}

function LineupBuilder({ team, side, takenIds, onChange }) {
  const { t } = useTranslation();
  const lineupIds = [...side.starting, ...side.substitutes];
  const nameOf = (id) => team.squad.find((m) => m.player.id === id)?.player.name ?? id;
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <AppText variant="title" numberOfLines={1} style={styles.flex}>
          {team.name}
        </AppText>
        <AppText tone={side.starting.length === KABADDI.playersOnCourt ? 'success' : 'warning'}>
          {t('setup.counts', {
            starting: side.starting.length,
            max: KABADDI.playersOnCourt,
            subs: side.substitutes.length,
            maxSubs: KABADDI.maxSubstitutes,
          })}
        </AppText>
      </View>
      <AppText tone="muted" variant="small">
        {t('setup.tapHint')}
      </AppText>
      {team.squad.length < KABADDI.minSquadSize ? (
        <AppText tone="warning">{t('setup.squadTooSmall')}</AppText>
      ) : null}
      {team.squad.map((member) => {
        const id = member.player.id;
        const state = side.starting.includes(id)
          ? 'starting'
          : side.substitutes.includes(id)
            ? 'substitute'
            : null;
        return (
          <PlayerRow
            key={id}
            member={member}
            state={state}
            taken={takenIds.has(id)}
            onPress={() => onChange(cycle(side, id))}
          />
        );
      })}
      <SelectSheetField
        label={t('setup.matchCaptain')}
        value={side.captainId}
        placeholder={t('setup.noCaptain')}
        options={lineupIds.map((id) => ({ value: id, label: nameOf(id) }))}
        onChange={(captainId) => onChange({ ...side, captainId })}
      />
    </View>
  );
}

function SetupForm({ match, teamA, teamB }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tossWinner, setTossWinner] = useState(match.tossWinner ?? '');
  const [tossDecision, setTossDecision] = useState(match.tossDecision ?? 'raid');
  const [sides, setSides] = useState(() => initialSides(match, teamA, teamB));
  const setSide = (key) => (side) => setSides((current) => ({ ...current, [key]: side }));

  const save = useMutation({
    mutationFn: () => matchesApi.setup(match.id, setupPayload({ tossWinner, tossDecision, sides })),
    onSuccess: async (updated) => {
      queryClient.setQueryData(qk.matches.detail(match.id), updated);
      await queryClient.invalidateQueries({ queryKey: qk.matches.control(match.id) });
      router.back();
    },
  });

  return (
    <View style={styles.form}>
      <View style={styles.section}>
        <AppText variant="title">{t('match.toss')}</AppText>
        <SegmentedControl
          label={t('setup.tossWinner')}
          value={tossWinner}
          onChange={setTossWinner}
          options={[teamA, teamB].map((team) => ({ value: team.id, label: team.shortName }))}
        />
        <SegmentedControl
          label={t('setup.tossDecision')}
          value={tossDecision}
          onChange={setTossDecision}
          options={['raid', 'court'].map((d) => ({
            value: d,
            label: t(`match.tossDecision.${d}`),
          }))}
        />
      </View>
      <LineupBuilder
        team={teamA}
        side={sides.A}
        takenIds={pickedIds(sides.B)}
        onChange={setSide('A')}
      />
      <LineupBuilder
        team={teamB}
        side={sides.B}
        takenIds={pickedIds(sides.A)}
        onChange={setSide('B')}
      />
      {save.isError ? <AppText tone="danger">{apiErrorText(t, save.error)}</AppText> : null}
      <Button
        onPress={() => save.mutate()}
        disabled={!setupReady({ tossWinner, sides })}
        loading={save.isPending}
      >
        {t('setup.save')}
      </Button>
    </View>
  );
}

export default function MatchSetupScreen({ matchId }) {
  const { t } = useTranslation();
  const match = useQuery({
    queryKey: qk.matches.detail(matchId),
    queryFn: () => matchesApi.get(matchId),
  });
  const teamAId = match.data?.teamA?.id;
  const teamBId = match.data?.teamB?.id;
  const teamA = useQuery({
    queryKey: qk.teams.detail(teamAId),
    queryFn: () => teamsApi.get(teamAId),
    enabled: Boolean(teamAId),
  });
  const teamB = useQuery({
    queryKey: qk.teams.detail(teamBId),
    queryFn: () => teamsApi.get(teamBId),
    enabled: Boolean(teamBId),
  });
  const queries = [match, teamA, teamB];
  const failed = queries.find((query) => query.isError);
  const loading = queries.some((query) => query.isPending);
  const subtitle = match.data
    ? `${match.data.teamA?.name} ${t('match.vs')} ${match.data.teamB?.name}`
    : null;

  let body = null;
  if (failed) {
    body = (
      <>
        <AppText tone="danger">{apiErrorText(t, failed.error)}</AppText>
        <Button variant="secondary" onPress={() => queries.forEach((query) => query.refetch())}>
          {t('common.retry')}
        </Button>
      </>
    );
  } else if (!loading) {
    body =
      match.data.status === 'upcoming' ? (
        <SetupForm key={match.data.id} match={match.data} teamA={teamA.data} teamB={teamB.data} />
      ) : (
        <AppText>{t('setup.notEditable')}</AppText>
      );
  }

  return (
    <Screen title={t('setup.title')} subtitle={subtitle}>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.lg },
  section: { gap: SPACING.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 2,
    borderRadius: RADII.md,
    padding: SPACING.sm,
  },
  jersey: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, minWidth: 0 },
});
