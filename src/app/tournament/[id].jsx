// Tournament — adapted from frontend/src/pages/public/TournamentDetails.jsx:
// overview, fixtures, points table, teams and leaders. (A captain's
// registration and the organiser's tools come with later phases.)
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { matchesApi, rankingsApi } from '../../api/matches.api.js';
import { qk } from '../../api/queryKeys.js';
import { tournamentsApi } from '../../api/tournaments.api.js';
import AppText from '../../components/common/AppText.jsx';
import Button from '../../components/common/Button.jsx';
import FollowButton from '../../components/common/FollowButton.jsx';
import {
  BackHeader,
  Card,
  Section,
  StatTile,
  TabStrip,
  TileGrid,
} from '../../components/common/Layout.jsx';
import ShareButton from '../../components/common/ShareButton.jsx';
import ShareImageButton from '../../components/common/ShareImageButton.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/States.jsx';
import MatchCard from '../../components/match/MatchCard.jsx';
import TeamCrest from '../../components/team/TeamCrest.jsx';
import ChampionBanner from '../../components/tournament/ChampionBanner.jsx';
import TournamentPlayers from '../../components/tournament/TournamentPlayers.jsx';
import {
  LeaderboardList,
  StandingsTable,
  TournamentHero,
} from '../../components/tournament/TournamentBits.jsx';
import { usePagedQuery } from '../../hooks/usePagedQuery.js';
import { SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { LEADERBOARD_CATEGORIES } from '../../utils/constants.js';
import { formatNumber } from '../../utils/format.js';

const TABS = Object.freeze(['overview', 'fixtures', 'standings', 'teams', 'leaders']);
// Fixtures come a page at a time, the next page on "Show more".
const FIXTURES_PAGE_SIZE = 20;
// The top three per category; everybody else is in the All players list below.
const LEADERS_LIMIT = 3;

// Loading, error and empty around a query's data.
function QueryBlock({ query, isEmpty, emptyTitle, children }) {
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (isEmpty?.(query.data)) return <EmptyState title={emptyTitle} />;
  return children(query.data);
}

function Overview({ tournament }) {
  const { t } = useTranslation();
  const router = useRouter();
  const stats = useQuery({
    queryKey: qk.tournaments.stats(tournament.id),
    queryFn: () => tournamentsApi.stats(tournament.id),
  });
  const value = (pick) => (stats.data ? formatNumber(pick(stats.data)) : '—');
  return (
    <>
      {tournament.description ? <AppText>{tournament.description}</AppText> : null}
      <TileGrid>
        <StatTile label={t('tournament.teams')} value={tournament.teamsCount} />
        <StatTile label={t('stats.matchesPlayed')} value={value((d) => d.matchesPlayed)} />
        <StatTile label={t('stats.totalPoints')} value={value((d) => d.totals.totalPoints)} />
        <StatTile label={t('stats.allOuts')} value={value((d) => d.totals.allOuts)} />
      </TileGrid>
      <TournamentLeaders tournamentId={tournament.id} />
      {stats.data?.topScorers.length > 0 ? (
        <Section title={t('tournament.topScorers')}>
          <Card>
            {stats.data.topScorers.map((row, index) => (
              <Pressable
                key={row.player.id}
                onPress={() => router.push(`/player/${row.player.id}`)}
                accessibilityRole="button"
                style={styles.row}
              >
                <AppText variant="score" tone="muted" style={styles.index}>
                  {index + 1}
                </AppText>
                <View style={styles.flex}>
                  <AppText weight="semibold" numberOfLines={1}>
                    {row.player.name}
                  </AppText>
                  {row.team ? (
                    <AppText variant="small" tone="muted" numberOfLines={1}>
                      {row.team.name}
                    </AppText>
                  ) : null}
                </View>
                <AppText variant="score">{row.totalPoints}</AppText>
              </Pressable>
            ))}
          </Card>
        </Section>
      ) : null}
    </>
  );
}

function Fixtures({ tournamentId }) {
  const { t } = useTranslation();
  // No order: the server puts live first, then the next fixtures, then results.
  const params = { tournament: tournamentId, limit: FIXTURES_PAGE_SIZE };
  const query = usePagedQuery({
    queryKey: qk.matches.list({ ...params, paged: true }),
    fetchPage: ({ page }) => matchesApi.list({ ...params, page }),
  });
  return (
    <QueryBlock
      query={query}
      isEmpty={() => query.items.length === 0}
      emptyTitle={t('tournament.noFixtures')}
    >
      {() => (
        <>
          {query.items.map((match) => (
            <MatchCard key={match.id} match={match} />
          ))}
          {query.hasNextPage ? (
            <Button
              variant="secondary"
              loading={query.isFetchingNextPage}
              onPress={() => query.fetchNextPage()}
            >
              {t('common.loadMore')}
            </Button>
          ) : null}
        </>
      )}
    </QueryBlock>
  );
}

function Standings({ tournamentId, championId }) {
  const { t } = useTranslation();
  const params = { tournament_id: tournamentId };
  const query = useQuery({
    queryKey: qk.rankings.teams(params),
    queryFn: () => rankingsApi.teams(params),
  });
  return (
    <QueryBlock
      query={query}
      isEmpty={(d) => d.rows.length === 0}
      emptyTitle={t('standings.empty')}
    >
      {(data) => <StandingsTable rows={data.rows} championId={championId} />}
    </QueryBlock>
  );
}

// The API's largest page (MAX_PAGE_SIZE), so a big competition still arrives
// whole on a screen that does not page yet.
const TEAMS_PAGE_SIZE = 100;

function Teams({ tournamentId }) {
  const { t } = useTranslation();
  const router = useRouter();
  // The entry list is paged on the API; the screen shows the first page, which
  // is every team of an ordinary competition. (The app's own paging comes with
  // the mobile pass.)
  const params = { limit: TEAMS_PAGE_SIZE };
  const query = useQuery({
    queryKey: qk.tournaments.teams(tournamentId, params),
    queryFn: () => tournamentsApi.teams(tournamentId, params),
  });
  return (
    <QueryBlock query={query} isEmpty={(d) => d.items.length === 0} emptyTitle={t('tournament.noTeams')}>
      {(data) =>
        data.items.map((registration) => (
          <Pressable
            key={registration.id}
            onPress={() => router.push(`/team/${registration.team.id}`)}
            accessibilityRole="button"
          >
            <Card style={styles.teamRow}>
              <TeamCrest team={registration.team} />
              <View style={styles.flex}>
                <AppText weight="semibold" numberOfLines={1}>
                  {registration.team.name}
                </AppText>
                <AppText variant="small" tone="muted">
                  {t('team.playersCount', { count: registration.squadCount })}
                </AppText>
              </View>
            </Card>
          </Pressable>
        ))
      }
    </QueryBlock>
  );
}

// The best raider, defender and all-rounder of this competition, one name
// each, on the tab the tournament opens on rather than only behind Leaders.
// Ported in spirit from the web's TournamentLeaders; the full boards stay on
// the Leaders tab.
function TournamentLeaders({ tournamentId }) {
  const { t } = useTranslation();
  const params = { tournament_id: tournamentId, limit: 1 };
  const query = useQuery({
    queryKey: qk.rankings.overview(params),
    queryFn: () => rankingsApi.overview(params),
  });
  const data = query.data;
  // Nobody is ranked until a ranked match has been finished, and three empty
  // cards say less than nothing: the section waits for a name.
  if (!data || LEADERBOARD_CATEGORIES.every((category) => !data[category]?.entries.length)) {
    return null;
  }
  return (
    <Section title={t('tournament.tab.leaders')}>
      {LEADERBOARD_CATEGORIES.map((category) => {
        const top = data[category]?.entries?.[0];
        if (!top) return null;
        return (
          <View key={category} style={styles.block}>
            <AppText variant="label" tone="muted">
              {t(`rankings.category.${category}`)}
            </AppText>
            <LeaderboardList entries={[top]} category={category} compact />
          </View>
        );
      })}
    </Section>
  );
}

function Leaders({ tournamentId }) {
  const { t } = useTranslation();
  const params = { tournament_id: tournamentId, limit: LEADERS_LIMIT };
  const query = useQuery({
    queryKey: qk.rankings.overview(params),
    queryFn: () => rankingsApi.overview(params),
  });
  return (
    <>
      <QueryBlock
        query={query}
        isEmpty={(d) => LEADERBOARD_CATEGORIES.every((c) => !d[c]?.entries.length)}
        emptyTitle={t('rankings.empty')}
      >
        {(data) =>
          LEADERBOARD_CATEGORIES.map((category) => (
            <View key={category} style={styles.block}>
              <AppText variant="label" tone="muted">
                {t(`rankings.category.${category}`)}
              </AppText>
              {data[category].entries.length ? (
                <LeaderboardList entries={data[category].entries} category={category} compact />
              ) : (
                <AppText tone="muted">{t('rankings.empty')}</AppText>
              )}
            </View>
          ))
        }
      </QueryBlock>
      <TournamentPlayers tournamentId={tournamentId} />
    </>
  );
}

export default function TournamentScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams();
  const [tab, setTab] = useState('overview');
  const query = useQuery({
    queryKey: qk.tournaments.detail(id),
    queryFn: () => tournamentsApi.get(id),
  });
  const tournament = query.data;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <BackHeader />
          {tournament ? (
            <View style={styles.shareActions}>
              <ShareButton
                path={`/tournament/${tournament.id}`}
                title={tournament.name}
                label={t('tournament.shareLabel', { name: tournament.name })}
              />
              <ShareImageButton kind="tournament" id={tournament.id} name={tournament.name} />
            </View>
          ) : null}
        </View>
        {query.isPending ? <LoadingState /> : null}
        {query.isError ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : null}
        {tournament ? (
          <>
            <TournamentHero
              tournament={tournament}
              actions={<FollowButton targetType="tournament" targetId={tournament.id} />}
            />
            {tournament.status === 'completed' ? <ChampionBanner tournament={tournament} /> : null}
            <TabStrip
              tabs={TABS.map((tabId) => ({ id: tabId, label: t(`tournament.tab.${tabId}`) }))}
              value={tab}
              onChange={setTab}
              label={tournament.name}
            />
            {tab === 'overview' ? <Overview tournament={tournament} /> : null}
            {tab === 'fixtures' ? <Fixtures tournamentId={id} /> : null}
            {tab === 'standings' ? (
              <Standings
                tournamentId={id}
                championId={tournament.status === 'completed' ? tournament.champion?.id : null}
              />
            ) : null}
            {tab === 'teams' ? <Teams tournamentId={id} /> : null}
            {tab === 'leaders' ? <Leaders tournamentId={id} /> : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shareActions: { flexDirection: 'row', gap: SPACING.sm },
  screen: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 44 },
  index: { width: 24 },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  block: { gap: SPACING.sm },
});
