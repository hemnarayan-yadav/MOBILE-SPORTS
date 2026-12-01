import { fireEvent, screen, within } from '@testing-library/react-native';
import PlayerBoard from '../components/match/PlayerBoard.jsx';
import { StandingsTable } from '../components/tournament/TournamentBits.jsx';
import { matchDirectory } from '../sports/kabaddi/commentary.js';
import { renderWithQuery } from './helpers.jsx';

// The points table names the champion of a completed tournament, and a
// match's players open up to what each of them did in it (one team at a time).

const row = (rank, id) => ({
  rank,
  team: { id, name: `Team ${id}`, shortName: id.toUpperCase() },
  played: 5,
  won: 3,
  lost: 2,
  tied: 0,
  scoreDiff: 4,
  points: 6,
  form: [],
});

describe('the points table winner', () => {
  it('marks the champion, wherever it finished, and reads it out with the row', async () => {
    await renderWithQuery(<StandingsTable rows={[row(1, 'pp'), row(2, 'dd')]} championId="dd" />);
    expect(screen.getAllByText('Winner')).toHaveLength(1);
    expect(screen.getByLabelText(/^2\. Team dd: .*, Winner/)).toBeTruthy();
  });

  it('shows no badge while there is no champion', async () => {
    await renderWithQuery(<StandingsTable rows={[row(1, 'pp')]} championId={null} />);
    expect(screen.queryByText('Winner')).toBeNull();
  });
});

const stats = (team, extra) => ({
  team,
  raids: 0,
  successfulRaids: 0,
  unsuccessfulRaids: 0,
  emptyRaids: 0,
  doOrDieRaids: 0,
  raidPoints: 0,
  touchPoints: 0,
  bonusPoints: 0,
  superRaids: 0,
  tacklePoints: 0,
  successfulTackles: 0,
  superTackles: 0,
  timesTouchedOut: 0,
  totalPoints: 0,
  ...extra,
});
const entry = (id, name, team, isStartingSeven) => ({
  player: { id, name, photoUrl: null },
  team,
  jerseyNumber: '1',
  playingRole: 'raider',
  isStartingSeven,
});

const MATCH = {
  sport: 'kabaddi',
  teamA: { id: 'ta', name: 'Dabang Delhi', shortName: 'DD' },
  teamB: { id: 'tb', name: 'Puneri Paltan', shortName: 'PP' },
  lineups: [entry('a1', 'Ashu Malik', 'ta', true), entry('b1', 'Aslam Inamdar', 'tb', true)],
  live: {
    raids: [
      { raidNumber: 2, raider: 'a1', outcome: 'empty' },
      { raidNumber: 1, raider: 'a1', outcome: 'successful' },
    ],
    playerStats: {
      a1: stats('A', { raids: 2, successfulRaids: 1, emptyRaids: 1, raidPoints: 2, touchPoints: 2, totalPoints: 2 }),
      b1: stats('B', { successfulTackles: 3, timesTouchedOut: 2, superTackles: 1 }),
    },
  },
};

describe('the match player board', () => {
  it('shows one team at a time, picked with a tab', async () => {
    await renderWithQuery(<PlayerBoard match={MATCH} directory={matchDirectory(MATCH)} />);
    expect(screen.getByText('Ashu Malik')).toBeTruthy();
    expect(screen.queryByText('Aslam Inamdar')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'Puneri Paltan' }));
    expect(screen.getByText('Aslam Inamdar')).toBeTruthy();
    expect(screen.queryByText('Ashu Malik')).toBeNull();
  });

  it('opens a player under their arrow to what they did in this match', async () => {
    await renderWithQuery(<PlayerBoard match={MATCH} directory={matchDirectory(MATCH)} />);
    const button = screen.getByRole('button', { expanded: false });
    await fireEvent.press(within(button).getByText('Ashu Malik'));
    expect(screen.getByRole('button', { expanded: true })).toBeTruthy();
    expect(screen.getByText('Total raids 2')).toBeTruthy();
    expect(screen.getByLabelText('Successful raids: 1')).toBeTruthy();
    expect(screen.getByLabelText('Raid sequence: Successful, Empty')).toBeTruthy();
  });

  it('shows a defender’s tackles as their raids are: the good ones and the ones they were out in', async () => {
    await renderWithQuery(<PlayerBoard match={MATCH} directory={matchDirectory(MATCH)} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Puneri Paltan' }));
    await fireEvent.press(screen.getByText('Aslam Inamdar'));
    expect(screen.getByText('Total tackles 5')).toBeTruthy();
    expect(screen.getByLabelText('Successful tackles: 3')).toBeTruthy();
    expect(screen.getByLabelText('Unsuccessful tackles: 2')).toBeTruthy();
    expect(screen.getByText('Super tackles: 1')).toBeTruthy();
  });
});
