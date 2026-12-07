// Rankings — adapted from frontend/src/pages/public/Rankings.jsx: the three
// player leaderboards and team standings, all-time or for one tournament.
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { rankingsApi } from '../../api/matches.api.js';
import { qk } from '../../api/queryKeys.js';
import { tournamentsApi } from '../../api/tournaments.api.js';
import AppText from '../../components/common/AppText.jsx';
import FilterBar, { locationChips } from '../../components/common/FilterBar.jsx';
import { ListHeader, TabStrip } from '../../components/common/Layout.jsx';
import SelectSheetField from '../../components/common/SelectSheetField.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/States.jsx';
import StateDistrictFields from '../../components/common/StateDistrictFields.jsx';
import { LeaderboardList, StandingsTable } from '../../components/tournament/TournamentBits.jsx';
import { useTabVisit } from '../../hooks/useTabVisit.js';
import { MIN_TOUCH, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { LEADERBOARD_CATEGORIES } from '../../utils/constants.js';
import { formatDateTime } from '../../utils/format.js';

const LIMIT = 50;
const TEAMS = 'teams';
const ALL_TIME = '';
const ANYWHERE = Object.freeze({ state: '', district: '' });
const isBoard = (id) => id === TEAMS || LEADERBOARD_CATEGORIES.includes(id);

function Result({ query, isEmpty, emptyTitle, emptyHint, children }) {
  const { t } = useTranslation();
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (isEmpty(query.data)) return <EmptyState title={emptyTitle} hint={emptyHint} />;
  return (
    <>
      {children(query.data)}
      {query.data.computedAt ? (
        <AppText variant="small" tone="muted">
          {t('rankings.updatedAt', { time: formatDateTime(query.data.computedAt) })}
        </AppText>
      ) : null}
    </>
  );
}

// Leaving the tab forgets the board, the scope and the place (useTabVisit).
export default function Rankings() {
  const visit = useTabVisit();
  return <RankingBoards key={visit} />;
}

function RankingBoards() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  // A link may name the board to open on (`/rankings?tab=teams`, from Home's
  // Top teams). It is read once and then taken off the route: the tab keeps its
  // params, so left there it would open every later visit on that board too.
  const { tab: asked } = useLocalSearchParams();
  const [tab, setTab] = useState(() => (isBoard(asked) ? asked : LEADERBOARD_CATEGORIES[0]));
  useEffect(() => {
    if (!isBoard(asked)) return;
    setTab(asked);
    router.setParams({ tab: undefined });
  }, [asked, router]);
  const [tournamentId, setTournamentId] = useState(ALL_TIME);
  // Every state until the reader picks one (owner, 2026-11-30); it used to open
  // on their own district.
  const [location, setLocation] = useState(ANYWHERE);
  const tournaments = useQuery({
    queryKey: qk.tournaments.list({ limit: LIMIT }),
    queryFn: () => tournamentsApi.list({ limit: LIMIT }),
  });
  const playerParams = {
    category: tab,
    limit: LIMIT,
    tournament_id: tournamentId,
    state: location.state,
    district: location.district,
  };
  const players = useQuery({
    queryKey: qk.rankings.players(playerParams),
    queryFn: () => rankingsApi.players(playerParams),
    enabled: tab !== TEAMS,
  });
  const teams = useQuery({
    queryKey: qk.rankings.teams({ tournament_id: tournamentId }),
    queryFn: () => rankingsApi.teams({ tournament_id: tournamentId }),
    enabled: tab === TEAMS,
  });

  const scopes = (tournaments.data?.items ?? []).map((item) => ({ value: item.id, label: item.name }));
  const scopeName = scopes.find(({ value }) => value === tournamentId)?.label ?? t('rankings.scope');
  const tabs = [
    ...LEADERBOARD_CATEGORIES.map((id) => ({ id, label: t(`rankings.category.${id}`) })),
    { id: TEAMS, label: t('rankings.teamStandings') },
  ];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <ListHeader title={t('rankings.pageTitle')} subtitle={t('rankings.pageSubtitle')} />
        {/* Which matches these tables are built from — the obvious next
            question, so the answer is one tap from the rankings. */}
        <Pressable
          onPress={() => router.push('/ranked-matches')}
          accessibilityRole="button"
          style={styles.link}
        >
          <AppText weight="semibold" tone="brandStrong">{`${t('rankedMatches.linkLabel')} ›`}</AppText>
        </Pressable>
        <FilterBar
          leading={<TabStrip tabs={tabs} value={tab} onChange={setTab} label={t('rankings.pageTitle')} />}
          chips={[
            ...(tournamentId
              ? [{ key: 'scope', label: scopeName, onRemove: () => setTournamentId(ALL_TIME) }]
              : []),
            ...locationChips(location, setLocation),
          ]}
          onClear={() => {
            setTournamentId(ALL_TIME);
            setLocation(ANYWHERE);
          }}
        >
          <SelectSheetField
            label={t('rankings.scope')}
            placeholder={t('rankings.allTime')}
            value={tournamentId}
            onChange={setTournamentId}
            options={scopes}
          />
          {/* Ranks inside a district are that district's own: a player who is
              41st in India and 2nd in Durg reads as 2nd here. */}
          <StateDistrictFields
            variant="filter"
            state={location.state}
            district={location.district}
            onChange={setLocation}
          />
        </FilterBar>
        {tab === TEAMS ? (
          <Result
            query={teams}
            isEmpty={(data) => data.rows.length === 0}
            emptyTitle={t('standings.empty')}
          >
            {(data) => <StandingsTable rows={data.rows} />}
          </Result>
        ) : (
          <Result
            query={players}
            isEmpty={(data) => data.entries.length === 0}
            emptyTitle={t('rankings.empty')}
            emptyHint={t('rankings.emptyHint')}
          >
            {(data) => <LeaderboardList entries={data.entries} category={tab} />}
          </Result>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  link: { minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'flex-start' },
});
