import { screen, within } from '@testing-library/react-native';
import { StandingsTable } from '../components/tournament/TournamentBits.jsx';
import { renderWithQuery } from './helpers.jsx';

// The points table's form: each team's latest results as small circles under
// its name, newest first (the API's `form`), and in the row's description.
const row = (rank, form) => ({
  rank,
  team: { id: `t${rank}`, name: `Team ${rank}`, shortName: `T${rank}` },
  played: 5,
  won: 3,
  lost: 2,
  tied: 0,
  scoreDiff: 12,
  points: 6,
  form,
});

describe('the points table form', () => {
  it('shows each result under the team, newest first', async () => {
    await renderWithQuery(<StandingsTable rows={[row(1, ['win', 'loss', 'win'])]} />);
    const team = screen.getByRole('button');
    const letters = within(team)
      .getAllByText(/^[WLT]$/, { includeHiddenElements: true })
      .map((node) => node.props.children);
    expect(letters).toEqual(['W', 'L', 'W']);
  });

  it('reads the form out as part of the row', async () => {
    await renderWithQuery(<StandingsTable rows={[row(1, ['win', 'loss'])]} />);
    expect(screen.getByRole('button', { name: /Points 6, Latest results, newest first: W, L$/ })).toBeTruthy();
  });

  it('shows nothing extra for a row computed before the table carried form', async () => {
    await renderWithQuery(<StandingsTable rows={[row(1, undefined)]} />);
    const team = screen.getByRole('button');
    expect(within(team).queryAllByText(/^[WLT]$/, { includeHiddenElements: true })).toHaveLength(0);
    expect(team.props.accessibilityLabel).toMatch(/ 6$/);
  });
});

describe('the points table columns', () => {
  // A tie is a result of its own: counted beside the wins and the losses, so
  // the three add up to the matches played.
  it('counts the ties in a column of their own', async () => {
    const tied = { ...row(1, undefined), played: 9, won: 4, lost: 3, tied: 2, points: 10 };
    await renderWithQuery(<StandingsTable rows={[tied]} />);
    expect(screen.getByLabelText('Tied')).toBeTruthy();
    const numbers = within(screen.getByRole('button'))
      .getAllByText(/^\d+$/)
      .map((node) => String(node.props.children));
    // The rank, then played, won, lost, tied, and the points.
    expect(numbers).toEqual(['1', '9', '4', '3', '2', '10']);
  });
});
