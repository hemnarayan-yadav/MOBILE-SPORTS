import { QueryClientProvider } from '@tanstack/react-query';
import { act, configure, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Matches from '../app/(tabs)/matches.jsx';
import Rankings from '../app/(tabs)/rankings.jsx';
import Tournaments from '../app/(tabs)/tournaments.jsx';
import '../i18n/index.js';
import { createQueryClient } from '../lib/queryClient.js';
import { useAuthStore } from '../store/authStore.js';
import { fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

// The bottom tabs as the navigator reports them: which one is in front, and the
// `blur` a screen hears when another tab — or a screen over them — comes up.
const mockTabs = {
  state: { index: 0, routes: [{ key: 'this' }, { key: 'other' }] },
  listeners: new Set(),
  getState: () => mockTabs.state,
  addListener: (event, listener) => {
    if (event === 'blur') mockTabs.listeners.add(listener);
    return () => mockTabs.listeners.delete(listener);
  },
};

// The tab's own params, which stay on the route until a screen changes them.
let mockParams = {};
const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  setParams: jest.fn((next) => {
    mockParams = { ...mockParams, ...next };
  }),
};

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useNavigation: () => mockTabs,
  useLocalSearchParams: () => mockParams,
  Redirect: () => null,
}));

configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(20_000);

const blur = () => act(async () => mockTabs.listeners.forEach((listener) => listener()));
const switchTab = async () => {
  mockTabs.state = { ...mockTabs.state, index: 1 };
  await blur();
  mockTabs.state = { ...mockTabs.state, index: 0 };
};
// A match or a team opened over the tabs: the tabs still point at this one.
const openOver = blur;

const team = (n) => ({ id: `t${n}`, name: `Team ${n}`, shortName: `T${n}`, logoUrl: null });
const match = (status) => ({
  id: `m-${status}`,
  sport: 'kabaddi',
  status,
  tournament: null,
  teamA: team(1),
  teamB: team(2),
  teamAScore: 40,
  teamBScore: 30,
  scheduledAt: '2026-09-20T10:00:00.000Z',
  startedAt: '2026-09-20T10:05:00.000Z',
  endedAt: '2026-09-20T11:15:00.000Z',
  phase: null,
  half: null,
  clock: null,
  rules: { firstHalfDurationSeconds: 1200, secondHalfDurationSeconds: 1200 },
});
const page = (items = []) => ({ items, pagination: { page: 1, limit: 12, total: items.length, totalPages: 1 } });

let api;
let liveMatches = [];
const selected = (name) => screen.getByRole('tab', { name }).props.accessibilityState?.selected;
const lastCall = (url) => api.calls.filter((call) => call.url === url).at(-1)?.params;

beforeEach(() => {
  resetSession();
  mockTabs.state = { index: 0, routes: [{ key: 'this' }, { key: 'other' }] };
  mockTabs.listeners.clear();
  mockParams = {};
  mockRouter.setParams.mockClear();
  liveMatches = [];
  api = fakeApi(({ url, params }) => {
    if (url === '/matches') return ok(page(params.status === 'live' ? liveMatches : [match('completed')]));
    if (url.startsWith('/rankings')) return ok({ entries: [], rows: [], computedAt: null });
    return ok(page());
  });
});
afterEach(() => api?.restore());

describe('the Matches tab', () => {
  it('opens on the latest results when nothing is live', async () => {
    await renderWithQuery(<Matches />);
    await waitFor(() => expect(selected('Completed')).toBe(true));
    expect(lastCall('/matches')).toMatchObject({ status: 'completed' });
    // The results themselves: the filters are behind their button.
    expect(screen.queryByLabelText('Tournament')).toBeNull();
    fireEvent.press(screen.getByLabelText('Filters'));
    await waitFor(() => expect(screen.getByLabelText('Tournament')).toBeTruthy());
  });

  it('opens on live matches when there are some', async () => {
    liveMatches = [match('live')];
    await renderWithQuery(<Matches />);
    await waitFor(() => expect(screen.getByText('Team 1')).toBeTruthy());
    expect(selected('Live')).toBe(true);
    expect(api.calls.every((call) => call.params?.status !== 'completed')).toBe(true);
  });

  it('still shows the Live tab to somebody who asks for it', async () => {
    await renderWithQuery(<Matches />);
    await waitFor(() => expect(selected('Completed')).toBe(true));
    fireEvent.press(screen.getByRole('tab', { name: 'Live' }));
    await waitFor(() => expect(selected('Live')).toBe(true));
  });

  it('forgets the chosen tab when left for another, and keeps it under a match', async () => {
    await renderWithQuery(<Matches />);
    await waitFor(() => expect(selected('Completed')).toBe(true));
    fireEvent.press(screen.getByRole('tab', { name: 'Upcoming' }));
    await waitFor(() => expect(selected('Upcoming')).toBe(true));

    await openOver();
    expect(selected('Upcoming')).toBe(true);
    await switchTab();
    await waitFor(() => expect(selected('Completed')).toBe(true));
  });
});

describe('the Tournaments tab', () => {
  it('forgets its filter when left for another', async () => {
    await renderWithQuery(<Tournaments />);
    fireEvent.press(screen.getByRole('tab', { name: 'Ongoing' }));
    await waitFor(() => expect(selected('Ongoing')).toBe(true));
    await openOver();
    expect(selected('Ongoing')).toBe(true);
    await switchTab();
    await waitFor(() => expect(selected('All')).toBe(true));
  });
});

describe('the Rankings tab', () => {
  it('opens on every state, whatever district the reader is from', async () => {
    useAuthStore.setState({ user: { id: 'u1', role: 'user', area: { state: 'HR', district: 'Rohtak' } } });
    await renderWithQuery(<Rankings />);
    // Nothing is on, so there is nothing to take off.
    expect(screen.getByLabelText('Filters')).toBeTruthy();
    expect(screen.queryByLabelText(/^Remove/)).toBeNull();
    await waitFor(() => expect(lastCall('/rankings/players')).toMatchObject({ state: '', district: '' }));
  });

  it('opens on the team standings when a link asks, and forgets it once left', async () => {
    mockParams = { tab: 'teams' };
    await renderWithQuery(<Rankings />);
    expect(selected('Team standings')).toBe(true);
    await waitFor(() => expect(api.calls.some((call) => call.url === '/rankings/teams')).toBe(true));
    expect(mockRouter.setParams).toHaveBeenCalledWith({ tab: undefined });

    await switchTab();
    await waitFor(() => expect(selected('Best raider')).toBe(true));
  });

  it('moves an open tab to the board a link asks for', async () => {
    const client = createQueryClient();
    client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } });
    const wrapper = ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const view = await render(<Rankings />, { wrapper });
    expect(selected('Best raider')).toBe(true);
    mockParams = { tab: 'teams' };
    await view.rerender(<Rankings />);
    await waitFor(() => expect(selected('Team standings')).toBe(true));
  });

  it('opens on the first board when a link names none it knows', async () => {
    mockParams = { tab: 'nonsense' };
    await renderWithQuery(<Rankings />);
    expect(selected('Best raider')).toBe(true);
    expect(mockRouter.setParams).not.toHaveBeenCalled();
  });
});
