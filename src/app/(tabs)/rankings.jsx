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
import Button from '../../components/common/Button.jsx';
import FilterBar, { locationChips } from '../../components/common/FilterBar.jsx';
import { ListHeader, TabStrip } from '../../components/common/Layout.jsx';
import SelectSheetField from '../../components/common/SelectSheetField.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/States.jsx';
import StateDistrictFields from '../../components/common/StateDistrictFields.jsx';
import { LeaderboardList, StandingsTable } from '../../components/tournament/TournamentBits.jsx';
import { usePagedQuery } from '../../hooks/usePagedQuery.js';
import { useTabVisit } from '../../hooks/useTabVisit.js';
import { MIN_TOUCH, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { LEADERBOARD_CATEGORIES } from '../../utils/constants.js';
import { formatDateTime } from '../../utils/format.js';

const LIMIT = 50;
// Boards and the points table come a page at a time, the next on "Show more".
const PAGE_SIZE = 20;
const TEAMS = 'teams';
const ALL_TIME = '';
const ANYWHERE = Object.freeze({ state: '', district: '' });
const isBoard = (id) => id === TEAMS || LEADERBOARD_CATEGORIES.includes(id);

function Result({ query, emptyTitle, emptyHint, children }) {
  const { t } = useTranslation();
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (query.items.length === 0) return <EmptyState title={emptyTitle} hint={emptyHint} />;
  const computedAt = query.data.pages[0]?.computedAt;
  return (
    <>
      {children(query.items)}
      {query.hasNextPage ? (
        <Button
          variant="secondary"
          loading={query.isFetchingNextPage}
          onPress={() => query.fetchNextPage()}
        >
          {t('common.loadMore')}
        </Button>
      ) : null}
      {computedAt ? (
        <AppText variant="small" tone="muted">
          {t('rankings.updatedAt', { time: formatDateTime(computedAt) })}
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
    limit: PAGE_SIZE,
    tournament_id: tournamentId,
    state: location.state,
    district: location.district,
  };
  const players = usePagedQuery({
    queryKey: qk.rankings.players({ ...playerParams, paged: true }),
    fetchPage: ({ page }) => rankingsApi.players({ ...playerParams, page }),
    itemsOf: (page) => page.entries,
    enabled: tab !== TEAMS,
  });
  const teamParams = { tournament_id: tournamentId, limit: PAGE_SIZE };
  const teams = usePagedQuery({
    queryKey: qk.rankings.teams({ ...teamParams, paged: true }),
    fetchPage: ({ page }) => rankingsApi.teams({ ...teamParams, page }),
    itemsOf: (page) => page.rows,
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
          <Result query={teams} emptyTitle={t('standings.empty')}>
            {(rows) => <StandingsTable rows={rows} />}
          </Result>
        ) : (
          <Result
            query={players}
            emptyTitle={t('rankings.empty')}
            emptyHint={t('rankings.emptyHint')}
          >
            {(entries) => <LeaderboardList entries={entries} category={tab} />}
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
