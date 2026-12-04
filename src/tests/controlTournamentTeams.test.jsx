// Taking a team back out of a tournament from KhelScore Control — the
// website's Remove, the same request, confirmed first.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import TournamentScreen from '../components/control/tournament/TournamentScreen.jsx';
import TournamentTeams from '../components/control/tournament/TournamentTeams.jsx';
import i18n from '../i18n/index.js';
import { fail, fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

const REGISTRATIONS = [
  { id: 'r1', team: { id: 'tA', name: 'Tigers' } },
  { id: 'r2', team: { id: 'tB', name: 'Lions' } },
];

let api;

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

beforeEach(() => {
  resetSession();
});

afterEach(() => {
  api?.restore();
});

const renderTeams = (locked = false) =>
  renderWithQuery(
    <TournamentTeams tournamentId="t1" locked={locked} registrations={REGISTRATIONS} />,
  );

describe('removing a team from a tournament', () => {
  it('asks first, then sends the same request the website does', async () => {
    api = fakeApi(() => ok({}));
    await renderTeams();
    await fireEvent.press(screen.getByLabelText('Remove Lions?'));

    expect(screen.getByText(/The team leaves this competition/)).toBeTruthy();
    expect(api.calls).toHaveLength(0);

    await fireEvent.press(screen.getAllByText('Remove').at(-1));
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(api.calls[0]).toMatchObject({ method: 'delete', url: '/admin/tournaments/t1/teams/tB' });
  });

  it('says why when the team still has matches scheduled', async () => {
    api = fakeApi(() => fail(409, 'TEAM_HAS_ACTIVE_MATCHES'));
    await renderTeams();
    await fireEvent.press(screen.getByLabelText('Remove Tigers?'));
    await fireEvent.press(screen.getAllByText('Remove').at(-1));

    expect(await screen.findByText("Finish or cancel this team's matches first")).toBeTruthy();
  });

  it('offers nothing to remove once the tournament is finished', async () => {
    await renderTeams(true);
    expect(screen.getByText('Tigers')).toBeTruthy();
    expect(screen.queryByText('Remove')).toBeNull();
  });
});

// A finished tournament can no longer change: the server refuses every write
// (TOURNAMENT_LOCKED), so the screen offers none, as the website does.
describe('a finished tournament', () => {
  const openTournament = async (status) => {
    api = fakeApi(({ url }) => {
      if (url === '/tournaments/t1') return ok({ id: 't1', name: 'Cup', status });
      if (url === '/tournaments/t1/teams') {
        return ok({ items: REGISTRATIONS, pagination: { page: 1, total: 2 } });
      }
      return ok({ items: [], pagination: { page: 1, total: 0 } });
    });
    await renderWithQuery(<TournamentScreen tournamentId="t1" />);
    await screen.findByText('Tigers');
  };

  it.each(['completed', 'cancelled'])(
    'offers no way to add teams or matches once %s',
    async (status) => {
      await openTournament(status);
      expect(screen.queryByText('Add teams')).toBeNull();
      expect(screen.queryByText('New team')).toBeNull();
      expect(screen.queryByText('New match')).toBeNull();
      expect(screen.queryByText('Remove')).toBeNull();
    },
  );

  it('offers them while the tournament is running', async () => {
    await openTournament('ongoing');
    expect(screen.getByText('Add teams')).toBeTruthy();
    expect(screen.getByText('New team')).toBeTruthy();
    expect(screen.getByText('New match')).toBeTruthy();
    expect(screen.getAllByText('Remove')).toHaveLength(2);
  });

  // The server schedules no match in a draft; its teams can still be built.
  it('offers teams but no match while the tournament is a draft', async () => {
    await openTournament('draft');
    expect(screen.getByText('Add teams')).toBeTruthy();
    expect(screen.getByText('New team')).toBeTruthy();
    expect(screen.queryByText('New match')).toBeNull();
  });
});
