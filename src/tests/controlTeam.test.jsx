// A new team created straight into a tournament from KhelScore Control: the
// squad rules the screen holds to before it sends anything, and the request it
// sends.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import NewTeamScreen from '../components/control/team/NewTeamScreen.jsx';
import {
  addMember,
  newTeamSchema,
  removeMember,
  setCaptain,
  squadProblem,
  toNewTeamPayload,
} from '../components/control/team/teamBuilder.js';
import i18n from '../i18n/index.js';
import { fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: mockBack }),
  useLocalSearchParams: () => ({}),
  usePathname: () => '/tournament/t1/new-team',
}));

const player = (n) => ({
  name: `Player ${n}`,
  phone: `+9198765432${String(n).padStart(2, '0')}`,
  jerseyNumber: String(n),
  playingRole: 'raider',
});

const squadOf = (size) =>
  Array.from({ length: size }, (_, i) => i + 1).reduce(
    (rows, n) => addMember(rows, player(n)).rows,
    [],
  );

describe('the squad a new team is built with', () => {
  it('makes the first player the captain until another is chosen', () => {
    const rows = squadOf(3);
    expect(rows.map((row) => row.isCaptain)).toEqual([true, false, false]);
    expect(setCaptain(rows, 2).map((row) => row.isCaptain)).toEqual([false, false, true]);
  });

  it('refuses the same number twice', () => {
    expect(addMember(squadOf(2), player(1))).toEqual({ error: 'team.memberDuplicate' });
  });

  it('hands the armband on when the captain is removed', () => {
    const rows = removeMember(setCaptain(squadOf(3), 1), 1);
    expect(rows.map((row) => [row.name, row.isCaptain])).toEqual([
      ['Player 1', true],
      ['Player 3', false],
    ]);
  });

  it('needs seven players, as the server does, and exactly one captain', () => {
    expect(squadProblem(squadOf(6))).toBe('errors.squadTooSmall');
    expect(squadProblem(squadOf(7))).toBeNull();
    expect(squadProblem(squadOf(7).map((row) => ({ ...row, isCaptain: false })))).toBe(
      'validation.captainRequired',
    );
  });

  it('checks the team name and short name with the rules every team form uses', () => {
    expect(newTeamSchema.safeParse({ name: 'Rampur Raiders', shortName: 'rr' }).data).toEqual({
      name: 'Rampur Raiders',
      shortName: 'RR',
    });
    expect(newTeamSchema.safeParse({ name: 'Rampur Raiders', shortName: 'R' }).success).toBe(false);
  });

  it('sends each player by name and mobile number', () => {
    const payload = toNewTeamPayload({ name: 'Rampur Raiders', shortName: 'RR' }, squadOf(7));
    expect(payload.members).toHaveLength(7);
    expect(payload.members[0]).toEqual({ ...player(1), isCaptain: true });
  });
});

describe('the new team screen', () => {
  let api;

  beforeAll(async () => {
    await i18n.changeLanguage('en');
  });

  beforeEach(() => {
    resetSession();
    mockBack.mockClear();
  });

  afterEach(() => {
    api?.restore();
  });

  async function addPlayer(n) {
    await fireEvent.press(screen.getAllByText('Add player')[0]);
    const values = player(n);
    await fireEvent.changeText(screen.getByLabelText('Full name'), values.name);
    await fireEvent.changeText(screen.getByLabelText('Phone number'), values.phone.slice(3));
    await fireEvent.changeText(screen.getByLabelText('Jersey number'), values.jerseyNumber);
    const buttons = screen.getAllByText('Add player');
    await fireEvent.press(buttons[buttons.length - 1]);
    await waitFor(() => expect(screen.getByText(values.name)).toBeTruthy());
  }

  async function fillTeam() {
    await fireEvent.changeText(screen.getByLabelText('Team name'), 'Rampur Raiders');
    await fireEvent.changeText(screen.getByLabelText('Short name'), 'rr');
  }

  it('sends nothing while the squad is too small', async () => {
    api = fakeApi(() => ok({ id: 't1', name: 'Gaon Cup' }));
    await renderWithQuery(<NewTeamScreen tournamentId="t1" />);
    await fillTeam();
    await addPlayer(1);

    await fireEvent.press(screen.getByText('Create team'));

    expect(await screen.findByText('Your squad needs at least 7 players')).toBeTruthy();
    expect(api.calls.some((call) => call.method === 'post')).toBe(false);
  });

  it('shows the squad problem with the team fields on the first press', async () => {
    api = fakeApi(() => ok({ id: 't1', name: 'Gaon Cup' }));
    await renderWithQuery(<NewTeamScreen tournamentId="t1" />);

    await fireEvent.press(screen.getByText('Create team'));

    expect(await screen.findByText('Your squad needs at least 7 players')).toBeTruthy();
    expect(api.calls.some((call) => call.method === 'post')).toBe(false);
  });

  it('creates the team in the tournament with its squad and captain', async () => {
    api = fakeApi((call) =>
      call.method === 'post'
        ? ok({ id: 'team1', name: 'Rampur Raiders' })
        : ok({ id: 't1', name: 'Gaon Cup' }),
    );
    await renderWithQuery(<NewTeamScreen tournamentId="t1" />);
    await fillTeam();
    for (let n = 1; n <= 7; n += 1) await addPlayer(n);
    await fireEvent.press(screen.getAllByLabelText('Captain Player 3')[0]);

    await fireEvent.press(screen.getByText('Create team'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const sent = api.calls.find((call) => call.method === 'post');
    expect(sent.url).toBe('/admin/tournaments/t1/new-team');
    expect(sent.body).toMatchObject({ name: 'Rampur Raiders', shortName: 'RR' });
    expect(sent.body.members).toHaveLength(7);
    expect(sent.body.members.filter((member) => member.isCaptain)).toEqual([
      { ...player(3), isCaptain: true },
    ]);
  });
});
