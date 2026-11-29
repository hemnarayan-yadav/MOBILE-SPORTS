// Team — adapted from frontend/src/pages/public/TeamProfile.jsx. Design v2
// ("Clean White"): the team in a glowing card in its own colour (`accentColor`,
// read from its logo), then its squad and matches, its recent form, top scorers
// and about — the same building blocks as a player's screen.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { matchesApi } from '../../api/matches.api.js';
import { qk } from '../../api/queryKeys.js';
import { teamsApi } from '../../api/teams.api.js';
import AppText from '../../components/common/AppText.jsx';
import Button from '../../components/common/Button.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import FollowButton from '../../components/common/FollowButton.jsx';
import { StatusBadge } from '../../components/common/Badge.jsx';
import { TabStrip } from '../../components/common/Layout.jsx';
import ShareButton from '../../components/common/ShareButton.jsx';
import ShareImageButton from '../../components/common/ShareImageButton.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/States.jsx';
import MatchCard from '../../components/match/MatchCard.jsx';
import { SquadBoard } from '../../components/team/TeamBits.jsx';
import TeamCrest from '../../components/team/TeamCrest.jsx';
import {
  AccentPhoto,
  CountTile,
  HeroCard,
  StatTrio,
  useAccent,
  V2Card,
  V2Toolbar,
} from '../../components/v2/V2Bits.jsx';
import { notify } from '../../store/noticeStore.js';
import { RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { apiErrorText } from '../../utils/apiErrors.js';
import { formatNumber } from '../../utils/format.js';
import { IMAGE_WIDTH, sizedImage } from '../../utils/image.js';

// About has a card of its own; the recent form and top scorers share a tab.
const TABS = Object.freeze(['squad', 'matches', 'stats']);
const MATCHES_LIMIT = 24;
const RECENT_RESULTS = 5;
// Form chips and dots: win / loss / tie (success, live, neutral tones as on the web).
const FORM_TONES = Object.freeze({ win: 'success', loss: 'live', tie: 'surface2' });
const FORM_DOTS = Object.freeze({ win: 'success', loss: 'live', tie: 'muted' });
const CREST_DISC = 98;
const BANNER_HEIGHT = 160;

const useTeamStats = (teamId) =>
  useQuery({ queryKey: qk.teams.stats(teamId), queryFn: () => teamsApi.stats(teamId) });

function RecentForm({ stats }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <V2Card
      title={t('team.recentForm')}
      aside={t('team.lostTied', { lost: stats.totals.lost, tied: stats.totals.tied })}
    >
      <View style={styles.form}>
        {stats.recentForm.map((result, index) => (
          // A result's place in the run is what it is; the run is never reordered.
          <View key={index} style={[styles.formChip, { backgroundColor: colors[FORM_TONES[result]] }]}>
            <AppText weight="bold" tone={result === 'tie' ? 'muted' : 'onLive'}>
              {t(`team.formLetter.${result}`)}
            </AppText>
          </View>
        ))}
      </View>
      {stats.recentMatches.slice(0, RECENT_RESULTS).map((match) => (
        <Pressable
          key={match.matchId}
          onPress={() => router.push(`/match/${match.matchId}`)}
          accessibilityRole="button"
          style={[styles.row, styles.divided, { borderTopColor: colors.border }]}
        >
          <TeamCrest team={match.opponent} size="xs" />
          <AppText weight="semibold" numberOfLines={1} style={styles.flex}>
            {match.opponent ? t('player.versus', { team: match.opponent.shortName ?? match.opponent.name }) : '—'}
          </AppText>
          <AppText display weight="bold" style={styles.score}>
            {`${match.pointsFor}–${match.pointsAgainst}`}
          </AppText>
          <View
            accessible
            accessibilityLabel={t(`team.formLetter.${match.result}`)}
            style={[styles.dot, { backgroundColor: colors[FORM_DOTS[match.result]] }]}
          />
        </Pressable>
      ))}
    </V2Card>
  );
}

function TopScorers({ players }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  if (players.length === 0) return null;
  return (
    <V2Card title={t('team.topPlayers')}>
      {players.map((row, index) => (
        <Pressable
          key={row.player.id}
          onPress={() => router.push(`/player/${row.player.id}`)}
          accessibilityRole="button"
          style={[styles.row, index > 0 && [styles.divided, { borderTopColor: colors.border }]]}
        >
          <AppText variant="score" tone="muted" style={styles.index}>
            {index + 1}
          </AppText>
          <AppText weight="semibold" numberOfLines={1} style={styles.flex}>
            {row.player.name}
          </AppText>
          <AppText variant="score">{row.totalPoints}</AppText>
        </Pressable>
      ))}
    </V2Card>
  );
}

// The Stats tab: the recent form and the top scorers.
function TeamGame({ teamId }) {
  const { t } = useTranslation();
  const query = useTeamStats(teamId);
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (!query.data?.totals?.played) return <EmptyState title={t('team.noStats')} />;
  return (
    <>
      <RecentForm stats={query.data} />
      <TopScorers players={query.data.topPlayers} />
    </>
  );
}

function TeamHeroCard({ team, accent, children }) {
  const { t } = useTranslation();
  const totals = useTeamStats(team.id).data?.totals;
  const place = [team.homeGround, team.city].filter(Boolean).join(', ');
  const facts = [
    place,
    team.foundedYear ? t('team.founded', { year: team.foundedYear }) : null,
    team.captain ? t('team.captainName', { name: team.captain.name }) : null,
  ].filter(Boolean);
  return (
    <HeroCard
      accent={accent}
      backdrop={
        team.bannerUrl ? (
          // Blurred, so that words painted on a banner read as texture.
          <Image
            source={{ uri: sizedImage(team.bannerUrl, { width: IMAGE_WIDTH.hero }) }}
            blurRadius={3}
            style={styles.banner}
            accessibilityIgnoresInvertColors
          />
        ) : null
      }
    >
      <AccentPhoto accent={accent} src={team.logoUrl} name={team.name} badge={team.shortName}>
        {/* The crest sits whole in the disc inside the ring: a logo is often square. */}
        <View style={styles.crestDisc}>
          <TeamCrest team={team} size="lg" />
        </View>
      </AccentPhoto>
      <AppText display weight="bold" accessibilityRole="header" style={styles.name}>
        {team.name}
      </AppText>
      {team.status !== 'active' ? <StatusBadge status={team.status} /> : null}
      {facts.length ? (
        <AppText variant="small" tone="muted" style={styles.center}>
          {facts.join(' · ')}
        </AppText>
      ) : null}
      <StatTrio
        items={[
          { label: t('standings.played'), value: totals ? formatNumber(totals.played) : '—' },
          { label: t('standings.won'), value: totals ? formatNumber(totals.won) : '—', highlight: true },
          { label: t('team.tab.squad'), value: formatNumber(team.squadCount ?? team.squad?.length ?? 0) },
        ]}
      />
      <View style={styles.heroActions}>{children}</View>
    </HeroCard>
  );
}

function TeamTiles({ teamId, accent }) {
  const { t } = useTranslation();
  const totals = useTeamStats(teamId).data?.totals;
  return (
    <View style={styles.tiles}>
      <CountTile label={t('stats.pointsFor')} value={totals ? formatNumber(totals.pointsFor) : '—'} />
      <CountTile
        label={t('stats.allOutsInflicted')}
        value={totals ? formatNumber(totals.allOutsInflicted) : '—'}
        color={accent.text}
      />
    </View>
  );
}

function TeamMatches({ teamId }) {
  const { t } = useTranslation();
  const params = { team: teamId, limit: MATCHES_LIMIT };
  const query = useQuery({
    queryKey: qk.matches.list(params),
    queryFn: () => matchesApi.list(params),
  });
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (query.data.items.length === 0) return <EmptyState title={t('team.noMatches')} />;
  return query.data.items.map((match) => <MatchCard key={match.id} match={match} />);
}

// The two people behind a squad who are not in it. Their numbers reach this
// screen only for whoever manages the team (the API decides), so a visitor is
// given the name alone.
function StaffCard({ labelKey, staff }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!staff?.name && !staff?.phone) return null;
  return (
    <View style={[styles.staff, { backgroundColor: colors.surface2 }]}>
      <AppText variant="label" tone="muted">
        {t(labelKey)}
      </AppText>
      <AppText weight="semibold">{staff.name ?? '—'}</AppText>
      {staff.phone ? (
        <AppText variant="small" tone="muted">
          {staff.phone}
        </AppText>
      ) : null}
    </View>
  );
}

function About({ team }) {
  const { t } = useTranslation();
  const hasStaff = Boolean(team.coach || team.teamManager);
  if (!team.description && !hasStaff) return null;
  return (
    <V2Card title={t('team.tab.about')}>
      {team.description ? <AppText>{team.description}</AppText> : null}
      <StaffCard labelKey="team.coachName" staff={team.coach} />
      <StaffCard labelKey="team.teamManagerName" staff={team.teamManager} />
    </V2Card>
  );
}

// For a player in this squad: ask to leave, or withdraw the request while the
// captain has not answered it. The captain of the team is not offered it — they
// hand the team over first, and the API says so.
function LeaveTeam({ team, membership }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: qk.teams.detail(team.id) });
  const onError = (error) => notify.error(apiErrorText(t, error));

  const ask = useMutation({
    mutationFn: () => teamsApi.requestLeave(team.id),
    onSuccess: () => {
      notify.success(t('squad.leaveRequested'));
      setAsking(false);
      refresh();
    },
    onError,
  });
  const withdraw = useMutation({
    mutationFn: () => teamsApi.cancelLeave(team.id),
    onSuccess: () => {
      notify.success(t('squad.leaveWithdrawn'));
      refresh();
    },
    onError,
  });

  if (membership.leaveRequestedAt) {
    return (
      <Button variant="secondary" loading={withdraw.isPending} onPress={() => withdraw.mutate()}>
        {t('squad.leaveWithdraw')}
      </Button>
    );
  }
  return (
    <>
      <Button variant="secondary" onPress={() => setAsking(true)}>
        {t('squad.leaveTeam')}
      </Button>
      <ConfirmDialog
        open={asking}
        title={t('squad.leaveTeam')}
        message={t('squad.leaveConfirm', { team: team.name })}
        confirmLabel={t('squad.leaveTeam')}
        loading={ask.isPending}
        onCancel={() => setAsking(false)}
        onConfirm={() => ask.mutate()}
      />
    </>
  );
}

export default function TeamScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams();
  const [tab, setTab] = useState('squad');
  const query = useQuery({ queryKey: qk.teams.detail(id), queryFn: () => teamsApi.get(id) });
  const team = query.data;
  // The viewer's own squad row, marked by the API; the captain's row carries no
  // leave control, because a captain hands the team over before leaving it.
  const membership = team?.squad.find((member) => member.isSelf);

  const accent = useAccent(team?.accentColor);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <V2Toolbar
          actions={
            team ? (
              <>
                <ShareButton
                  path={`/team/${team.id}`}
                  title={team.name}
                  label={t('team.shareLabel', { name: team.name })}
                  look="round"
                />
                <ShareImageButton kind="team" id={team.id} name={team.name} look="roundInk" />
              </>
            ) : null
          }
        />
        {query.isPending ? <LoadingState /> : null}
        {query.isError ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : null}
        {team ? (
          <>
            <TeamHeroCard team={team} accent={accent}>
              <FollowButton targetType="team" targetId={team.id} />
              {membership && !membership.isCaptain ? <LeaveTeam team={team} membership={membership} /> : null}
            </TeamHeroCard>
            <TeamTiles teamId={team.id} accent={accent} />
            <TabStrip
              tabs={TABS.map((tabId) => ({ id: tabId, label: t(`team.tab.${tabId}`) }))}
              value={tab}
              onChange={setTab}
              label={team.name}
            />
            {tab === 'squad' ? <SquadBoard squad={team.squad} /> : null}
            {tab === 'matches' ? <TeamMatches teamId={id} /> : null}
            {tab === 'stats' ? <TeamGame teamId={team.id} /> : null}
            <About team={team} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.lg, paddingBottom: SPACING.xxl },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  name: { fontSize: 38, lineHeight: 40, textAlign: 'center' },
  banner: { position: 'absolute', left: 0, right: 0, top: 0, height: BANNER_HEIGHT, opacity: 0.15 },
  crestDisc: { width: CREST_DISC, height: CREST_DISC, alignItems: 'center', justifyContent: 'center' },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SPACING.sm },
  tiles: { flexDirection: 'row', gap: SPACING.md },
  staff: { borderRadius: 14, padding: SPACING.md, gap: 2 },
  score: { fontSize: 18, lineHeight: 22 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  form: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  formChip: {
    width: 36,
    height: 36,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 44 },
  index: { width: 24 },
});
