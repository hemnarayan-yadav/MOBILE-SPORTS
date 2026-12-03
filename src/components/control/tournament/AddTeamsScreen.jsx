// Existing teams straight into a tournament — the organiser's direct add, with
// no invitation and no approval queue (`POST /admin/tournaments/:id/teams`).
// Search by name, tick the teams, add them in one go.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { organiserApi } from '../../../api/organiser.api.js';
import { qk } from '../../../api/queryKeys.js';
import { teamsApi } from '../../../api/teams.api.js';
import { tournamentsApi } from '../../../api/tournaments.api.js';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';
import { RADII, SPACING } from '../../../theme/tokens.js';
import { useTheme } from '../../../theme/useTheme.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import { APPROVED_TEAMS_PARAMS } from '../../../utils/constants.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';
import Screen from '../../common/Screen.jsx';
import { LoadingState } from '../../common/States.jsx';
import TextField from '../../common/TextField.jsx';

const TEAMS_PARAMS = { ...APPROVED_TEAMS_PARAMS, page: 1 };
const SEARCH_LIMIT = 30;

function TeamChoice({ team, picked, already, onToggle }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onToggle}
      disabled={already}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: picked || already, disabled: already }}
      style={[
        styles.choice,
        { borderColor: picked ? colors.brand : colors.border, opacity: already ? 0.5 : 1 },
      ]}
    >
      <AppText weight="bold" numberOfLines={1} style={styles.flex}>
        {team.name}
      </AppText>
      <AppText tone="muted" variant="small">
        {already ? t('app.control.alreadyIn') : picked ? '✓' : team.shortName}
      </AppText>
    </Pressable>
  );
}

export default function AddTeamsScreen({ tournamentId }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState([]);
  const term = useDebouncedValue(search.trim());
  const params = { search: term || undefined, limit: SEARCH_LIMIT };

  const found = useQuery({
    queryKey: qk.teams.list(params),
    queryFn: () => teamsApi.list(params),
  });
  const current = useQuery({
    queryKey: qk.tournaments.teams(tournamentId, TEAMS_PARAMS),
    queryFn: () => tournamentsApi.teams(tournamentId, TEAMS_PARAMS),
  });
  const inTournament = new Set((current.data?.items ?? []).map((entry) => entry.team?.id));
  const add = useMutation({
    mutationFn: () => organiserApi.addTeams(tournamentId, picked),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['tournaments'] });
      router.back();
    },
  });
  const toggle = (id) =>
    setPicked((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  return (
    <Screen title={t('app.control.addTeams')}>
      <View style={styles.body}>
        <TextField
          label={t('app.control.searchTeams')}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
        />
        {found.isPending ? <LoadingState /> : null}
        {(found.data?.items ?? []).map((team) => (
          <TeamChoice
            key={team.id}
            team={team}
            already={inTournament.has(team.id)}
            picked={picked.includes(team.id)}
            onToggle={() => toggle(team.id)}
          />
        ))}
        {add.isError ? <AppText tone="danger">{apiErrorText(t, add.error)}</AppText> : null}
        <Button onPress={() => add.mutate()} disabled={picked.length === 0} loading={add.isPending}>
          {t('app.control.addPicked', { count: picked.length })}
        </Button>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACING.sm },
  flex: { flex: 1 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 2,
  },
});
