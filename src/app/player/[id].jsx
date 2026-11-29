// Player — adapted from frontend/src/pages/public/PlayerProfile.jsx. Design v2
// ("Clean White"): the player in a glowing card wearing the colour read from
// their photo (`accentColor`), then their game in cards — the glow, the photo
// ring and the form chart all follow that colour.
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { qk } from '../../api/queryKeys.js';
import { playersApi } from '../../api/teams.api.js';
import AppText from '../../components/common/AppText.jsx';
import Badge from '../../components/common/Badge.jsx';
import ShareButton from '../../components/common/ShareButton.jsx';
import ShareImageButton from '../../components/common/ShareImageButton.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/common/States.jsx';
import { WinMargin } from '../../components/match/MatchResult.jsx';
import FormChart from '../../components/player/FormChart.jsx';
import { oneDecimal } from '../../components/player/formPoints.js';
import { PlayingRoleBadge } from '../../components/player/PlayerBits.jsx';
import TeamCrest from '../../components/team/TeamCrest.jsx';
import {
  AccentPhoto,
  CountTile,
  Donut,
  FactLine,
  HeroCard,
  NumberRow,
  StatTrio,
  useAccent,
  V2Card,
  V2Toolbar,
} from '../../components/v2/V2Bits.jsx';
import { SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { formatDate, formatNumber, formatPercent } from '../../utils/format.js';

function PlayerHero({ player, accent }) {
  const { t } = useTranslation();
  const router = useRouter();
  const stats = player.careerStats ?? {};
  const matches = stats.matches ?? 0;
  const place = [...new Set([player.hometown, player.location?.district].filter(Boolean))].join(', ');
  const facts = [
    player.age !== null && player.age !== undefined ? t('player.years', { count: player.age }) : null,
    player.heightCm ? `${player.heightCm} cm` : null,
    player.weightKg ? `${player.weightKg} kg` : null,
  ].filter(Boolean);

  return (
    <HeroCard accent={accent}>
      <AccentPhoto
        accent={accent}
        src={player.photoUrl}
        name={player.name}
        badge={player.membership ? `#${player.membership.jerseyNumber}` : null}
      />
      <AppText display weight="bold" accessibilityRole="header" style={styles.name}>
        {player.name}
      </AppText>
      {player.currentTeam || place ? (
        <View style={styles.subtitle}>
          {player.currentTeam ? (
            <Pressable
              onPress={() => router.push(`/team/${player.currentTeam.id}`)}
              accessibilityRole="link"
              style={styles.teamLink}
            >
              <TeamCrest team={player.currentTeam} size="xs" />
              <AppText variant="small" weight="semibold">
                {player.currentTeam.name}
              </AppText>
            </Pressable>
          ) : null}
          {place ? (
            <AppText variant="small" tone="muted">
              {player.currentTeam ? `· ${place}` : place}
            </AppText>
          ) : null}
        </View>
      ) : null}
      <View style={styles.badges}>
        {player.membership ? <PlayingRoleBadge role={player.membership.playingRole} /> : null}
        {!player.currentTeam ? <Badge tone="ink">{t('player.freeAgent')}</Badge> : null}
      </View>
      {facts.length ? (
        <AppText variant="small" tone="muted">
          {facts.join(' · ')}
        </AppText>
      ) : null}
      <StatTrio
        items={[
          { label: t('stats.matches'), value: formatNumber(matches) },
          { label: t('stats.totalPoints'), value: formatNumber(stats.totalPoints), highlight: true },
          {
            label: t('player.pointsPerMatch'),
            value: matches ? oneDecimal((stats.totalPoints ?? 0) / matches) : '—',
          },
        ]}
      />
    </HeroCard>
  );
}

function GameCards({ player, rates, accent }) {
  const { t } = useTranslation();
  const stats = player.careerStats ?? {};
  return (
    <>
      <View style={styles.tiles}>
        <CountTile label={t('stats.super10s')} value={formatNumber(stats.super10s)} />
        <CountTile label={t('stats.high5s')} value={formatNumber(stats.high5s)} color={accent.text} />
      </View>
      <V2Card style={styles.raidCard}>
        {rates ? (
          <Donut
            ratio={rates.raidSuccessRate}
            text={formatPercent(rates.raidSuccessRate)}
            label={`${t('stats.raidSuccessRate')} ${formatPercent(rates.raidSuccessRate)}`}
          />
        ) : (
          <LoadingState />
        )}
        <View style={styles.raidFacts}>
          <AppText display weight="bold" accessibilityRole="header" style={styles.cardTitle}>
            {t('stats.raidSuccessRate')}
          </AppText>
          <FactLine label={t('stats.raidPoints')} value={formatNumber(stats.raidPoints)} />
          <FactLine label={t('stats.superRaids')} value={formatNumber(stats.superRaids)} />
        </View>
      </V2Card>
      <V2Card title={t('player.defence')}>
        <NumberRow
          items={[
            { label: t('stats.tacklePoints'), value: formatNumber(stats.tacklePoints) },
            { label: t('stats.superTackles'), value: formatNumber(stats.superTackles) },
            { label: t('stats.tackleSuccessRate'), value: rates ? formatPercent(rates.tackleSuccessRate) : '—' },
          ]}
        />
      </V2Card>
    </>
  );
}

function RecentMatches({ matches }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <V2Card title={t('player.recentMatches')}>
      {matches.map((m) => (
        <Pressable
          key={m.matchId}
          onPress={() => router.push(`/match/${m.matchId}`)}
          accessibilityRole="button"
          style={styles.row}
        >
          <View style={styles.flex}>
            <AppText weight="semibold" numberOfLines={1}>
              {`${m.teamA?.shortName ?? ''} ${m.teamAScore} – ${m.teamBScore} ${m.teamB?.shortName ?? ''}`}
            </AppText>
            <AppText variant="small" tone="muted" numberOfLines={1}>
              {formatDate(m.playedAt)}
              {m.tournament ? ` · ${m.tournament.name}` : ''}
            </AppText>
            <WinMargin match={m} />
          </View>
          {m.isMvp ? <Badge tone="brand">{t('match.mvp')}</Badge> : null}
          <AppText variant="score">{m.totalPoints}</AppText>
        </Pressable>
      ))}
    </V2Card>
  );
}

function History({ history }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <V2Card title={t('player.history')}>
      {history.map((entry, index) => (
        <Pressable
          key={`${entry.team.id}-${index}`}
          onPress={() => router.push(`/team/${entry.team.id}`)}
          accessibilityRole="button"
          style={[styles.historyRow, { backgroundColor: colors.surface2 }]}
        >
          <TeamCrest team={entry.team} size="sm" />
          <View style={styles.flex}>
            <AppText weight="semibold" numberOfLines={1}>
              {entry.team.name}
            </AppText>
            <AppText variant="small" tone="muted">
              {`#${entry.jerseyNumber} · ${formatDate(entry.joinedAt)} – ${entry.leftAt ? formatDate(entry.leftAt) : t('player.present')}`}
            </AppText>
          </View>
        </Pressable>
      ))}
    </V2Card>
  );
}

export default function PlayerScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams();
  const player = useQuery({ queryKey: qk.players.detail(id), queryFn: () => playersApi.get(id) });
  const stats = useQuery({
    queryKey: qk.players.stats(id),
    queryFn: () => playersApi.stats(id),
    enabled: player.isSuccess,
  });
  const p = player.data;
  const accent = useAccent(p?.accentColor);
  const recent = stats.data?.recentMatches ?? [];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <V2Toolbar
          actions={
            p ? (
              <>
                <ShareButton
                  path={`/player/${p.id}`}
                  title={p.name}
                  label={t('player.shareLabel', { name: p.name })}
                  look="round"
                />
                <ShareImageButton kind="player" id={p.id} name={p.name} look="roundInk" />
              </>
            ) : null
          }
        />
        {player.isPending ? <LoadingState /> : null}
        {player.isError ? (
          <ErrorState error={player.error} onRetry={() => player.refetch()} />
        ) : null}
        {p ? (
          <>
            <PlayerHero player={p} accent={accent} />
            {p.bio ? (
              <V2Card>
                <AppText>{p.bio}</AppText>
              </V2Card>
            ) : null}
            <GameCards player={p} rates={stats.data?.rates} accent={accent} />
            {stats.isPending ? <LoadingState /> : null}
            {recent.length ? (
              <>
                <FormChart matches={recent} accent={accent} />
                <RecentMatches matches={recent} />
              </>
            ) : null}
            {stats.data && !recent.length ? (
              <V2Card title={t('player.recentForm')}>
                <EmptyState title={t('player.noMatches')} />
              </V2Card>
            ) : null}
            {p.history?.length > 0 ? <History history={p.history} /> : null}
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
  name: { fontSize: 38, lineHeight: 40, textAlign: 'center' },
  subtitle: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: SPACING.xs },
  teamLink: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, minHeight: 32 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SPACING.xs },
  tiles: { flexDirection: 'row', gap: SPACING.md },
  raidCard: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  raidFacts: { flex: 1, gap: 10 },
  cardTitle: { fontSize: 24, lineHeight: 28 },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, minHeight: 48 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md, borderRadius: 14 },
});
