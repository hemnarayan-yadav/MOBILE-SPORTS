// Adapted from frontend/src/components/tournament/TournamentPlayers.jsx: the
// phone shows the next page under the last ("Show more") instead of numbered
// pages.
import { keepPreviousData } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { qk } from '../../api/queryKeys.js';
import { tournamentsApi } from '../../api/tournaments.api.js';
import { usePagedQuery } from '../../hooks/usePagedQuery.js';
import { RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { formatNumber } from '../../utils/format.js';
import AppText from '../common/AppText.jsx';
import Avatar from '../common/Avatar.jsx';
import Button from '../common/Button.jsx';
import SegmentedControl from '../common/SegmentedControl.jsx';

// Everybody who scored in a tournament's finished matches, a page at a time
// (owner, 2026-12-22): the Leaders tab keeps its top three per category above
// this list. Sorting is done by the server, so a page is always the next slice.
export const PLAYERS_PAGE_SIZE = 20;
const SORTS = Object.freeze([
  { value: 'total', field: 'totalPoints', label: 'tournament.sortTotal' },
  { value: 'raid', field: 'raidPoints', label: 'tournament.sortRaid' },
  { value: 'tackle', field: 'tacklePoints', label: 'tournament.sortTackle' },
]);

function PlayerRow({ entry, field, first }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const sort = SORTS.find((s) => s.field === field);
  return (
    <Pressable
      onPress={() => router.push(`/player/${entry.player.id}`)}
      accessibilityRole="button"
      style={[styles.row, !first && [styles.rowBorder, { borderTopColor: colors.border }]]}
    >
      <AppText weight="semibold" tone="muted" style={styles.position}>
        {entry.position}
      </AppText>
      <Avatar src={entry.player.photoUrl} name={entry.player.name} size="sm" />
      <View style={styles.flex}>
        <AppText weight="semibold" numberOfLines={1}>
          {entry.player.name}
        </AppText>
        <AppText variant="small" tone="muted" numberOfLines={1}>
          {entry.team?.name ?? t('player.freeAgent')} ·{' '}
          {t('stats.matchesCount', { count: entry.matches })}
        </AppText>
        <AppText variant="small" tone="muted" numberOfLines={1}>
          {SORTS.filter((s) => s.field !== field)
            .map((s) => `${t(s.label)} ${formatNumber(entry[s.field])}`)
            .join(' · ')}
        </AppText>
      </View>
      <View style={styles.scoreCol}>
        <AppText variant="score">{formatNumber(entry[field])}</AppText>
        <AppText variant="label" tone="muted">
          {t(sort.label)}
        </AppText>
      </View>
    </Pressable>
  );
}

export default function TournamentPlayers({ tournamentId }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [sort, setSort] = useState('total');
  const params = { sort, limit: PLAYERS_PAGE_SIZE };
  const query = usePagedQuery({
    queryKey: qk.tournaments.players(tournamentId, params),
    fetchPage: ({ page }) => tournamentsApi.players(tournamentId, { ...params, page }),
    // Another order keeps the list on screen until its first page is in, so
    // the page does not jump while it loads.
    placeholderData: keepPreviousData,
  });
  // The order the rows on screen were sorted by: the old one while the new
  // order's first page is still on its way.
  const shownSort = query.data?.pages[0]?.sort ?? sort;
  const field = SORTS.find((s) => s.value === shownSort).field;

  // Nobody has scored yet: the section stays out of the way.
  if (query.isSuccess && query.total === 0) return null;
  if (query.isError) return null;
  return (
    <View style={styles.block}>
      <AppText variant="label" tone="muted">
        {t('tournament.allPlayers')}
      </AppText>
      <AppText variant="small" tone="muted">
        {t('tournament.allPlayersHint')}
      </AppText>
      <SegmentedControl
        label={t('tournament.allPlayers')}
        value={sort}
        onChange={setSort}
        options={SORTS.map((s) => ({ value: s.value, label: t(s.label) }))}
      />
      {query.items.length ? (
        <View
          testID="tournament-players"
          style={[styles.table, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          {query.items.map((entry, index) => (
            <PlayerRow key={entry.player.id} entry={entry} field={field} first={index === 0} />
          ))}
        </View>
      ) : null}
      {query.hasNextPage || query.isPending ? (
        <Button
          variant="secondary"
          loading={query.isPending || query.isFetchingNextPage}
          onPress={() => query.fetchNextPage()}
        >
          {t('common.loadMore')}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: SPACING.sm },
  table: { borderWidth: 1, borderRadius: RADII.xxl, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth },
  position: { minWidth: 24, textAlign: 'center' },
  flex: { flex: 1 },
  scoreCol: { alignItems: 'flex-end' },
});
