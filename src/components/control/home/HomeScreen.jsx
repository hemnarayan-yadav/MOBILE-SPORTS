// KhelScore Control's first screen: the organiser's matches — live first, then
// what is coming — and their tournaments. The server scopes both lists: an
// Admin sees the tournaments assigned to them, a Manager or Super Admin every
// one.
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { organiserApi } from '../../../api/organiser.api.js';
import { qk } from '../../../api/queryKeys.js';
import { useAuthStore } from '../../../store/authStore.js';
import { SPACING } from '../../../theme/tokens.js';
import { useTheme } from '../../../theme/useTheme.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';
import { LanguageSwitcher } from '../../common/Controls.jsx';
import { TabStrip } from '../../common/Layout.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../common/States.jsx';
import { useSignOut } from '../auth/NotOrganiser.jsx';
import { MatchRow, TournamentRow } from './Rows.jsx';

const LIVE = { status: 'live', limit: 20 };
const UPCOMING = { status: 'upcoming', order: 'asc', limit: 30 };
const TOURNAMENTS = { limit: 50 };

function List({ query, empty, render }) {
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  const items = query.data?.items ?? [];
  if (items.length === 0) return empty ? <EmptyState title={empty} /> : null;
  return <View style={styles.list}>{items.map(render)}</View>;
}

export default function HomeScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const name = useAuthStore((s) => s.user?.name);
  const { signOut, pending } = useSignOut();
  const [tab, setTab] = useState('matches');

  const live = useQuery({
    queryKey: qk.organiser.matches(LIVE),
    queryFn: () => organiserApi.matches(LIVE),
  });
  const upcoming = useQuery({
    queryKey: qk.organiser.matches(UPCOMING),
    queryFn: () => organiserApi.matches(UPCOMING),
  });
  const tournaments = useQuery({
    queryKey: qk.organiser.tournaments(TOURNAMENTS),
    queryFn: () => organiserApi.tournaments(TOURNAMENTS),
    enabled: tab === 'tournaments',
  });
  const shown = tab === 'matches' ? [live, upcoming] : [tournaments];
  const refreshing = shown.some((query) => query.isRefetching);
  const refresh = () => shown.forEach((query) => query.refetch());

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      >
        <View style={styles.top}>
          <View style={styles.flex}>
            <AppText variant="title">{t('app.control.name')}</AppText>
            {name ? (
              <AppText tone="muted" variant="small">
                {name}
              </AppText>
            ) : null}
          </View>
          {/* A link, not a button: the app's Button takes the row's whole width. */}
          <Pressable onPress={signOut} disabled={pending} accessibilityRole="button" hitSlop={8}>
            <AppText tone="brandStrong" weight="bold">
              {t('app.control.signOut')}
            </AppText>
          </Pressable>
        </View>
        <LanguageSwitcher />
        <TabStrip
          label={t('app.control.name')}
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'matches', label: t('app.control.matches') },
            { id: 'tournaments', label: t('app.control.tournaments') },
          ]}
        />
        {tab === 'matches' ? (
          <>
            <List query={live} render={(match) => <MatchRow key={match.id} match={match} />} />
            <AppText variant="label" tone="muted">
              {t('app.control.upcoming')}
            </AppText>
            <List
              query={upcoming}
              empty={t('app.control.noMatches')}
              render={(match) => <MatchRow key={match.id} match={match} />}
            />
          </>
        ) : (
          <>
            <Button onPress={() => router.push('/tournament/new')}>
              {t('app.control.newTournament')}
            </Button>
            <List
              query={tournaments}
              empty={t('app.control.noTournaments')}
              render={(tournament) => <TournamentRow key={tournament.id} tournament={tournament} />}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md },
  top: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
  list: { gap: SPACING.sm },
});
