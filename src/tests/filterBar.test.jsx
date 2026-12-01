import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import Matches from '../app/(tabs)/matches.jsx';
import Rankings from '../app/(tabs)/rankings.jsx';
import Notices from '../app/notices.jsx';
import Players from '../app/players.jsx';
import Teams from '../app/teams.jsx';
import '../i18n/index.js';
import { locationChips } from '../components/common/FilterBar.jsx';
import { fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(20_000);

const page = { items: [], pagination: { page: 1, limit: 12, total: 0, totalPages: 0 } };
const TOURNAMENTS = { ...page, items: [{ id: 'tr1', name: 'Durg Kabaddi League' }, { id: 'tr2', name: 'Bhilai Open' }] };

let api;
const last = (url) => api.calls.filter((call) => call.url === url).at(-1)?.params;
const openFilters = async () => {
  await fireEvent.press(await screen.findByLabelText(/^Filters/));
  await screen.findByText('Show results');
};
const pick = async (label, option) => {
  await fireEvent.press(screen.getByLabelText(label));
  // A long list (the states) is searched, as a person would.
  const search = screen.queryAllByLabelText('Search').at(-1);
  if (search) await fireEvent.changeText(search, option);
  await fireEvent.press(await screen.findByLabelText(option));
};

beforeEach(() => {
  resetSession();
  api = fakeApi(({ url }) => {
    if (url === '/tournaments') return ok(TOURNAMENTS);
    if (url.startsWith('/rankings')) return ok({ entries: [], rows: [], computedAt: null });
    return ok(page);
  });
});
afterEach(() => api?.restore());

describe('a list’s filters', () => {
  it('stand behind one button on every list, so nothing is open above it', async () => {
    for (const [Screen, field] of [
      [Teams, 'State'],
      [Players, 'State'],
      [Notices, 'Year'],
      [Rankings, 'State'],
      [Matches, 'Round'],
    ]) {
      const view = await renderWithQuery(<Screen />);
      await screen.findByLabelText('Filters');
      expect(screen.queryByLabelText(field)).toBeNull();
      await openFilters();
      expect(screen.getByLabelText(field)).toBeTruthy();
      await view.unmount();
    }
  });

  it('say how many are on, and show each as a chip that takes it off', async () => {
    await renderWithQuery(<Teams />);
    await openFilters();
    await pick('State', 'Haryana');
    await pick('District', 'Rohtak');
    await waitFor(() => expect(last('/teams')).toMatchObject({ state: 'HR', district: 'Rohtak' }));
    await fireEvent.press(screen.getByText('Show results'));

    expect(await screen.findByLabelText('Filters, 2 on')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Remove Rohtak'));
    await waitFor(() => expect(last('/teams')).toMatchObject({ state: 'HR', district: '' }));
    expect(await screen.findByLabelText('Filters, 1 on')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Remove Haryana'));
    expect(await screen.findByLabelText('Filters')).toBeTruthy();
  });

  it('are all cleared from the sheet', async () => {
    await renderWithQuery(<Players />);
    await openFilters();
    expect(screen.queryByText('Clear filters')).toBeNull();
    await pick('State', 'Haryana');
    await fireEvent.press(await screen.findByText('Clear filters'));
    await waitFor(() => expect(last('/players')).toMatchObject({ state: '', district: '' }));
    expect(screen.queryByText('Clear filters')).toBeNull();
  });

  it('narrow the rankings to one competition', async () => {
    await renderWithQuery(<Rankings />);
    await waitFor(() => expect(api.calls.some((call) => call.url === '/tournaments')).toBe(true));
    await openFilters();
    await pick('Show rankings for', 'Bhilai Open');
    await waitFor(() => expect(last('/rankings/players')).toMatchObject({ tournament_id: 'tr2' }));
    expect(await screen.findByLabelText('Remove Bhilai Open')).toBeTruthy();
  });

  it('name a match filter the way it reads', async () => {
    await renderWithQuery(<Matches />);
    await openFilters();
    await pick('Tournament', 'Durg Kabaddi League');
    await pick('Round', 'Final');
    await pick('Played', 'Last 7 days');
    for (const label of ['Durg Kabaddi League', 'Final', 'Last 7 days']) {
      expect(await screen.findByLabelText(`Remove ${label}`)).toBeTruthy();
    }
    expect(within(screen.getByLabelText('Filters, 3 on')).getByText('3')).toBeTruthy();
  });
});

describe('the chips of a place', () => {
  it('take the district off with the state, and alone', () => {
    const onChange = jest.fn();
    const [state, district] = locationChips({ state: 'HR', district: 'Rohtak' }, onChange);
    district.onRemove();
    expect(onChange).toHaveBeenLastCalledWith({ state: 'HR', district: '' });
    state.onRemove();
    expect(onChange).toHaveBeenLastCalledWith({ state: '', district: '' });
    expect(locationChips({ state: '', district: '' }, onChange)).toEqual([]);
  });
});
