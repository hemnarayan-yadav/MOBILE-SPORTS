import { screen } from '@testing-library/react-native';
import MatchCard from '../components/match/MatchCard.jsx';
import MatchFog from '../components/match/MatchFog.jsx';
import ScoreBoard from '../components/match/ScoreBoard.jsx';
import '../i18n/index.js';
import { renderWithQuery } from './helpers.jsx';

const RED = '#c81e1e';
const team = (n, accentColor) => ({ id: `t${n}`, name: `Team ${n}`, shortName: `T${n}`, logoUrl: null, accentColor });
const match = (a, b) => ({
  id: 'm1',
  sport: 'kabaddi',
  status: 'upcoming',
  teamA: team(1, a),
  teamB: team(2, b),
  teamAScore: 0,
  teamBScore: 0,
  winner: null,
  scheduledAt: '2026-12-05T10:00:00.000Z',
  tournament: null,
});
const fog = () => screen.queryByTestId('match-fog', { includeHiddenElements: true });
const gradients = () => JSON.stringify(screen.toJSON()).match(/"name":"fog[AB]"/g) ?? [];

describe('the fog behind a match', () => {
  it('is on a card and on the scoreboard when a team has a colour', async () => {
    const view = await renderWithQuery(<MatchCard match={match(RED, null)} />);
    expect(fog()).toBeTruthy();
    await view.unmount();
    await renderWithQuery(<ScoreBoard match={match(null, RED)} directory={{}} />);
    expect(fog()).toBeTruthy();
  });

  it('is not there when neither has', async () => {
    const view = await renderWithQuery(<MatchCard match={match(null, undefined)} />);
    expect(fog()).toBeNull();
    await view.unmount();
    await renderWithQuery(<ScoreBoard match={match(null, 'red')} directory={{}} />);
    expect(fog()).toBeNull();
  });

  it('draws only the sides that have one', async () => {
    const view = await renderWithQuery(<MatchFog teamA={team(1, RED)} teamB={team(2, null)} />);
    expect(gradients()).toEqual(['"name":"fogA"']);
    await view.unmount();
    await renderWithQuery(<MatchFog teamA={team(1, RED)} teamB={team(2, '#15803d')} deep />);
    expect(gradients()).toHaveLength(2);
  });
});
