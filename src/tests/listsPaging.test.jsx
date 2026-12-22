// Lists that come a page at a time (owner, 2026-12-22): a tournament's All
// players under its leaders, the Rankings tab's boards and the live feed.
import { configure, fireEvent, screen, waitFor } from '@testing-library/react-native';
import Rankings from '../app/(tabs)/rankings.jsx';
import { FEED_PAGE_SIZE, RaidFeed } from '../components/match/MatchSections.jsx';
import TournamentPlayers from '../components/tournament/TournamentPlayers.jsx';
import '../i18n/index.js';
import { getSportUI } from '../sports/index.js';
import { fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(20_000);

const pageOf = (items, page, totalPages, total) => ({
  items,
  pagination: { page, limit: 20, total, totalPages },
});
const scorer = (n) => ({
  position: n,
  player: { id: `p${n}`, name: `Player ${n}`, photoUrl: null },
  team: { id: 't1', name: 'Durg Warriors' },
  matches: 3,
  totalPoints: 100 - n,
  raidPoints: 60 - n,
  tacklePoints: 40,
});

let api;
beforeEach(() => resetSession());
afterEach(() => api?.restore());

describe('a tournament’s All players', () => {
  it('lists a page, then the next one on Show more', async () => {
    api = fakeApi(({ params }) =>
      params.page === 1
        ? ok(pageOf([scorer(1), scorer(2)], 1, 2, 3))
        : ok(pageOf([scorer(3)], 2, 2, 3)),
    );
    await renderWithQuery(<TournamentPlayers tournamentId="tr1" />);
    await screen.findByText('Player 2');
    expect(screen.queryByText('Player 3')).toBeNull();
    expect(api.calls[0]).toMatchObject({
      url: '/tournaments/tr1/players',
      params: { sort: 'total', limit: 20, page: 1 },
    });

    await fireEvent.press(screen.getByText('Show more'));
    await screen.findByText('Player 3');
    expect(screen.queryByText('Show more')).toBeNull();
  });

  it('asks the server for the order the reader picks', async () => {
    api = fakeApi(() => ok(pageOf([scorer(1)], 1, 1, 1)));
    await renderWithQuery(<TournamentPlayers tournamentId="tr1" />);
    await screen.findByText('Player 1');
    await fireEvent.press(screen.getByRole('radio', { name: 'Raid' }));
    await waitFor(() => expect(api.calls.at(-1).params).toMatchObject({ sort: 'raid', page: 1 }));
  });

  it('stays out of the way while nobody has scored', async () => {
    api = fakeApi(() => ok(pageOf([], 1, 0, 0)));
    await renderWithQuery(<TournamentPlayers tournamentId="tr1" />);
    await waitFor(() => expect(api.calls).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText('All players')).toBeNull());
  });
});

describe('the Rankings tab', () => {
  it('pages a board 20 at a time', async () => {
    const entry = (n) => ({
      rank: n,
      score: 50 - n,
      matches: 2,
      metrics: {},
      player: { id: `p${n}`, name: `Raider ${n}` },
      team: null,
    });
    api = fakeApi(({ url, params }) => {
      if (url !== '/rankings/players') return ok(pageOf([], 1, 0, 0));
      return params.page === 1
        ? ok({
            entries: [entry(1)],
            computedAt: null,
            pagination: { page: 1, limit: 20, total: 2, totalPages: 2 },
          })
        : ok({
            entries: [entry(2)],
            computedAt: null,
            pagination: { page: 2, limit: 20, total: 2, totalPages: 2 },
          });
    });
    await renderWithQuery(<Rankings />);
    await screen.findByText('Raider 1');
    const board = api.calls.find((call) => call.url === '/rankings/players');
    expect(board.params).toMatchObject({ limit: 20, page: 1 });

    await fireEvent.press(screen.getByText('Show more'));
    await screen.findByText('Raider 2');
    expect(screen.getByText('Raider 1')).toBeTruthy();
  });
});

describe('the live feed', () => {
  const match = {
    sport: 'kabaddi',
    status: 'live',
    teamA: { name: 'Durg', shortName: 'DRG' },
    teamB: { name: 'Bhilai', shortName: 'BHL' },
    lineups: [],
  };
  // Newest first, as buildTimeline gives it: timeout 30 is the latest.
  const timeline = Array.from({ length: 30 }, (_, i) => ({
    kind: 'event',
    key: `e${30 - i}`,
    half: 1,
    at: '2026-12-22T10:00:00.000Z',
    event: { type: 'timeout', team: i % 2 ? 'A' : 'B' },
  }));
  const directory = getSportUI('kabaddi').matchDirectory(match);

  it('opens on its newest items and shows older ones on Show more', async () => {
    await renderWithQuery(<RaidFeed match={match} timeline={timeline} directory={directory} />);
    expect(screen.getAllByText(/take a timeout/)).toHaveLength(FEED_PAGE_SIZE);
    await fireEvent.press(screen.getByText('Show more'));
    expect(screen.getAllByText(/take a timeout/)).toHaveLength(30);
    expect(screen.queryByText('Show more')).toBeNull();
  });

  it('keeps the summary to its own few items, with nothing to open', async () => {
    await renderWithQuery(
      <RaidFeed match={match} timeline={timeline} directory={directory} limit={5} />,
    );
    expect(screen.getAllByText(/take a timeout/)).toHaveLength(5);
    expect(screen.queryByText('Show more')).toBeNull();
  });
});
