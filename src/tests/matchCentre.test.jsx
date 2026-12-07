// The match centre with real API snapshots (fixtures generated from the
// backend's serializers): the scoreboard, the sections of each status, the
// commentary and the reconnecting notice.
const mockSocket = { connected: true };
jest.mock('../hooks/useMatchSocket.js', () => ({ useMatchSocket: () => mockSocket }));

import { act, configure, fireEvent, screen, within } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import { Dimensions } from 'react-native';
import MatchScreen from '../app/match/[id].jsx';
import { getSportUI } from '../sports/index.js';
import completed from './fixtures/match-completed.json';
import live from './fixtures/match-live.json';
import upcoming from './fixtures/match-upcoming.json';
import { fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

configure({ asyncUtilTimeout: 5000 });

let api;
const nameOf = (match, id) => match.lineups.find((entry) => entry.player.id === id)?.player.name;

async function openMatch(match) {
  useLocalSearchParams.mockReturnValue({ id: match.id });
  api = fakeApi(({ url }) => {
    if (url === `/matches/${match.id}`) return ok(match);
    if (url === '/matches/head-to-head') {
      return ok({ played: 0, winsA: 0, winsB: 0, ties: 0, matches: [] });
    }
    return ok({});
  });
  await renderWithQuery(<MatchScreen />);
  await screen.findAllByText(match.teamA.name);
}

beforeEach(() => {
  resetSession();
  mockSocket.connected = true;
});
afterEach(() => api?.restore());

describe('live match', () => {
  it('shows the score, the half, who is raiding and the raid-by-raid commentary', async () => {
    await openMatch(live);

    expect(screen.getByLabelText(`${live.teamA.name} 2, ${live.teamB.name} 1`)).toBeTruthy();
    expect(screen.getByText('Half 1')).toBeTruthy();
    expect(
      screen.getByText(`${nameOf(live, live.live.currentRaid.raider)} is raiding`),
    ).toBeTruthy();
    // Newest first: raid 4 is a one-point touch, raid 2 was empty.
    const raid4 = live.live.raids.find((r) => r.raidNumber === 4);
    expect(
      screen.getByText(`${nameOf(live, raid4.raider)} touches 1 defender and gets back safely.`),
    ).toBeTruthy();
    const raid2 = live.live.raids.find((r) => r.raidNumber === 2);
    expect(screen.getByText(`Empty raid by ${nameOf(live, raid2.raider)}.`)).toBeTruthy();
  });

  it('switches to the lineups and the statistics', async () => {
    await openMatch(live);
    await fireEvent.press(screen.getByRole('tab', { name: 'Lineups' }));
    expect(screen.getAllByText('Starting 7')).toHaveLength(2);

    await fireEvent.press(screen.getByRole('tab', { name: 'Stats' }));
    const row = screen.getByLabelText(/^Total points:/);
    expect(within(row).getByText('2')).toBeTruthy();
  });

  // The points the other side gave away, so the rows add up to the score.
  it('shows the extra points the snapshot counts', async () => {
    const counted = structuredClone(live);
    counted.live.teamStats.A.extraPoints = 0;
    counted.live.teamStats.B.extraPoints = 0;
    await openMatch(counted);
    await fireEvent.press(screen.getByRole('tab', { name: 'Stats' }));
    expect(
      screen.getByLabelText(`Extra points: ${live.teamA.shortName} 0, ${live.teamB.shortName} 0`),
    ).toBeTruthy();
  });

  // A snapshot from a server older than the row: nothing to show, not a 0.
  it('leaves out a statistic the snapshot does not carry', async () => {
    await openMatch(live);
    await fireEvent.press(screen.getByRole('tab', { name: 'Stats' }));
    expect(screen.getByLabelText(/^Technical points:/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Extra points:/)).toBeNull();
  });

  // The controller's two corrections. Neither scores anything, so the feed has
  // to say in words what was changed.
  it('reads the controller’s corrections in the feed', async () => {
    const corrected = structuredClone(live);
    corrected.live.events = [
      ...corrected.live.events,
      { type: 'raid_cancelled', half: 1, team: 'A', raidNumber: 4, at: '2026-09-15T10:12:00.000Z' },
      {
        type: 'next_raid_override',
        half: 1,
        team: 'B',
        previousTeam: 'A',
        at: '2026-09-15T10:13:00.000Z',
      },
    ];
    await openMatch(corrected);

    expect(screen.getByText('Last raid cancelled by controller.')).toBeTruthy();
    expect(
      screen.getByText(`The controller gave the next raid to ${corrected.teamB.name}.`),
    ).toBeTruthy();
  });

  // Owner, 2026-12-07: with team A's raider on the mat the board said "Next
  // raid: A". The engine moves `nextRaidingTeam` on only when the raid ends.
  it('names the other side as next while a raid is on', async () => {
    expect(live.live.currentRaid.team).toBe(live.live.nextRaidingTeam);
    await openMatch(live);
    expect(screen.getByText(`Next raid: ${live.teamB.shortName}`)).toBeTruthy();
    expect(screen.queryByText(`Next raid: ${live.teamA.shortName}`)).toBeNull();
  });

  it('puts do-or-die on the raid being played', async () => {
    const doOrDie = structuredClone(live);
    doOrDie.live.teams.A.doOrDieNext = true;
    await openMatch(doOrDie);
    const raider = nameOf(live, live.live.currentRaid.raider);
    expect(screen.getByText(`${raider} is raiding · Do-or-die`)).toBeTruthy();
    expect(screen.getByText(`Next raid: ${live.teamB.shortName}`)).toBeTruthy();
  });

  // Owner, 2026-12-07: "SONA is raiding", nothing more — no seconds counted.
  it('names the raider on the mat, with no seconds', async () => {
    await openMatch(live);
    const line = screen.getByTestId('raid-status');
    const raider = nameOf(live, live.live.currentRaid.raider);
    expect(within(line).getByText(`${raider} is raiding`)).toBeTruthy();
    expect(screen.queryByText(/^\d+s$/)).toBeNull();
  });

  it('keeps the raiding line on the board between raids', async () => {
    const between = structuredClone(live);
    between.live.currentRaid = null;
    between.live.nextRaidingTeam = 'B';
    await openMatch(between);
    const line = screen.getByTestId('raid-status');
    expect(within(line).getByText('Waiting for the raid')).toBeTruthy();
    expect(screen.queryByText(/^\d+s$/)).toBeNull();
    expect(screen.getByText(`Next raid: ${live.teamB.shortName}`)).toBeTruthy();
  });

  it('leaves time added to or taken off the half out of the feed', async () => {
    const extended = structuredClone(live);
    extended.live.events = [
      ...extended.live.events,
      { type: 'half_extended', half: 1, seconds: 30, at: '2026-09-15T10:12:00.000Z' },
      { type: 'half_extended', half: 1, seconds: -5, at: '2026-09-15T10:13:00.000Z' },
    ];
    await openMatch(extended);
    expect(screen.queryByText('Time changed')).toBeNull();
  });

  it('waits for the first raid, not for a match already on', async () => {
    await openMatch({ ...live, live: { ...live.live, raids: [], events: [], currentRaid: null } });
    expect(
      screen.getByText('The raid feed will appear here once the first raid is played.'),
    ).toBeTruthy();
  });

  it('says when the live connection is being restored', async () => {
    mockSocket.connected = false;
    await openMatch(live);
    expect(screen.getByText('Reconnecting…')).toBeTruthy();
  });

  // The score and the tabs stay put while the feed under them scrolls.
  it('scrolls the section alone, under a board that stays put', async () => {
    await openMatch(live);
    const section = screen.getByTestId('match-sections');
    const raid2 = live.live.raids.find((r) => r.raidNumber === 2);
    expect(within(section).getByText(`Empty raid by ${nameOf(live, raid2.raider)}.`)).toBeTruthy();
    const score = `${live.teamA.name} 2, ${live.teamB.name} 1`;
    expect(screen.getByLabelText(score)).toBeTruthy();
    expect(within(section).queryByLabelText(score)).toBeNull();
    expect(within(section).queryByRole('tab', { name: 'Lineups' })).toBeNull();
  });

  it('scrolls as one page on a screen too short to pin the board', async () => {
    const window = Dimensions.get('window');
    Dimensions.set({ window: { ...window, height: 640 } });
    try {
      await openMatch(live);
      expect(screen.queryByTestId('match-sections')).toBeNull();
      expect(screen.getByLabelText(`${live.teamA.name} 2, ${live.teamB.name} 1`)).toBeTruthy();
    } finally {
      await act(async () => Dimensions.set({ window }));
    }
  });
});

describe('upcoming match', () => {
  it('counts down and shows the match information and head-to-head', async () => {
    await openMatch(upcoming);
    expect(screen.getByText('Days')).toBeTruthy();
    expect(screen.getByText('Village Ground')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Head to head' }));
    expect(await screen.findByText("These teams haven't played each other yet.")).toBeTruthy();
  });
});

describe('completed match', () => {
  it('leads with the player of the match', async () => {
    await openMatch(completed);
    expect(screen.getByText('Player of the match')).toBeTruthy();
    expect(screen.getAllByText(completed.mvp.name).length).toBeGreaterThan(0);
    expect(screen.getByText('Full time')).toBeTruthy();
  });

  // The result in words, not two numbers left to be compared: Team 2 won 2–1.
  it('announces the winner and the margin', async () => {
    await openMatch(completed);
    expect(screen.getByText('Winner')).toBeTruthy();
    expect(screen.getByText('Team 2 won by 1 point')).toBeTruthy();
  });

  // Ended by force with the trailing side named: no margin can be true.
  it('says a forced winner was declared, never by how much', async () => {
    const forced = { ...completed, winner: completed.teamA.id, isForcedResult: true };
    await openMatch(forced);
    expect(screen.getByText(`${completed.teamA.name} declared winner`)).toBeTruthy();
    expect(screen.queryByText(/won by/i)).toBeNull();
  });

  it('says a tie was a tie, naming nobody', async () => {
    await openMatch({ ...completed, winner: null, isTie: true, teamBScore: completed.teamAScore });
    expect(screen.queryByText('Winner')).toBeNull();
    expect(screen.getAllByText('Match tied').length).toBeGreaterThan(0);
  });

  // A result entered afterwards: there is no feed to wait for.
  it('says when a match kept no raid-by-raid record', async () => {
    await openMatch({ ...completed, live: { ...completed.live, raids: [], events: [] } });
    expect(screen.getByText('No raid-by-raid record was kept for this match.')).toBeTruthy();
    expect(screen.queryByText(/once the first raid/)).toBeNull();
  });
});

describe('sport registry', () => {
  it('gives kabaddi its own UI and falls back to it for an unknown sport', () => {
    expect(getSportUI('kabaddi').teamStatRows).toContain('superTackles');
    expect(getSportUI('cricket')).toBe(getSportUI('kabaddi'));
  });
});
