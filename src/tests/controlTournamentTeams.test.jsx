// Taking a team back out of a tournament from KhelScore Control — the
// website's Remove, the same request, confirmed first.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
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

const renderTeams = (status = 'ongoing') =>
  renderWithQuery(
    <TournamentTeams tournamentId="t1" status={status} registrations={REGISTRATIONS} />,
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
    for (const status of ['completed', 'cancelled']) {
      const view = await renderTeams(status);
      expect(screen.getByText('Tigers')).toBeTruthy();
      expect(screen.queryByText('Remove')).toBeNull();
      view.unmount();
    }
  });
});
