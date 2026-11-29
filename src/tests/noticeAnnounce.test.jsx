// Announcing a tournament from the app: the same form as the website's — the
// poster and five things typed by hand (name, date, ground, state, district),
// every one required, nothing read off the poster by a model (owner,
// 2026-11-29).
// A whole form screen rendered per test, with pickers opened in most: slower
// than the 5 s default on a cold or busy run, like the other screen suites.
jest.setTimeout(20_000);

jest.mock('../api/notices.api.js', () => ({
  noticesApi: { submit: jest.fn() },
}));

// The upload itself (picker, media API) is ImageField's own business and has
// its own tests; here it only has to hand the form an uploaded poster.
const mockAsset = {
  id: '6ab399eb995024308e988299',
  url: 'https://cdn.test/poster.jpg',
  optimized: null,
};
jest.mock('../components/common/ImageField.jsx', () => {
  const { Pressable, Text } = require('react-native');
  // The real field writes its error in the reader's language; so does this one.
  const t = (key) => require('../i18n/index.js').default.t(key);
  return function MockImageField({ label, onChange, error }) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`Upload ${label}`} onPress={() => onChange(mockAsset.url)}>
        <Text>{label}</Text>
        {error?.message ? <Text>{t(error.message)}</Text> : null}
      </Pressable>
    );
  };
});

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => ({}),
  Redirect: () => null,
  Link: ({ children }) => children,
}));

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { noticesApi } from '../api/notices.api.js';
import AnnounceTournament from '../app/notice/new.jsx';
import NoticeHost from '../components/common/NoticeHost.jsx';
import i18n from '../i18n/index.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';
import { formatDate } from '../utils/format.js';
import { renderWithQuery, resetSession } from './helpers.jsx';

const renderForm = () =>
  renderWithQuery(
    <>
      <AnnounceTournament />
      <NoticeHost />
    </>,
  );

// Opens a picker sheet and taps one of its options, through the sheet's own
// search (the list is a FlatList, see location.test.jsx).
async function pick(label, option) {
  await fireEvent.press(screen.getByLabelText(label));
  const search = await screen.findByLabelText('Search');
  await fireEvent.changeText(search, option);
  await fireEvent.press(await screen.findByLabelText(option));
  await waitFor(() => expect(screen.queryByLabelText('Search')).toBeNull());
}

// Today, from the date sheet: the month grid opens on the current month.
const TODAY = new Date();
const todayISO = `${TODAY.getFullYear()}-${String(TODAY.getMonth() + 1).padStart(2, '0')}-${String(TODAY.getDate()).padStart(2, '0')}`;
async function pickToday() {
  await fireEvent.press(screen.getByLabelText('Date'));
  await fireEvent.press(await screen.findByLabelText(formatDate(todayISO)));
  await waitFor(() => expect(screen.queryByLabelText('Choose year')).toBeNull());
}

async function fillAll() {
  await fireEvent.press(screen.getByLabelText('Upload Poster'));
  await fireEvent.changeText(screen.getByLabelText('Tournament name'), 'Gram Eramsahi Kabaddi');
  await pickToday();
  await fireEvent.changeText(screen.getByLabelText('Ground or village'), 'ग्राम एरमसाही');
  await pick('State', 'Chhattisgarh');
  await pick('District', 'Bilaspur');
}

// The screen's title says the same, so the button is found by its role.
const announce = async () => {
  await fireEvent.press(await screen.findByRole('button', { name: 'Announce a tournament' }));
};

beforeEach(async () => {
  resetSession();
  mockBack.mockClear();
  mockPush.mockClear();
  noticesApi.submit.mockReset();
  noticesApi.submit.mockResolvedValue({ id: 'n1' });
  useAuthStore.setState({
    status: AUTH_STATUS.AUTHENTICATED,
    user: { id: 'u1', name: 'Ravi', role: 'user' },
    accessToken: 'token',
  });
  await act(() => i18n.changeLanguage('en'));
});

describe('announcing a tournament', () => {
  it('asks for the poster and the five fields, and offers nothing else to fill in', async () => {
    await renderForm();

    for (const label of ['Upload Poster', 'Tournament name', 'Date', 'Ground or village', 'State', 'District']) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(screen.queryByText('Fill from poster')).toBeNull();
    expect(screen.queryByLabelText('Prize 1')).toBeNull();
    expect(screen.queryByLabelText('Contact number')).toBeNull();
  });

  it('sends nothing until every one is filled in', async () => {
    await renderForm();

    await announce();

    expect(await screen.findByText('Add the poster')).toBeTruthy();
    expect(screen.getAllByText('This field is required').length).toBeGreaterThanOrEqual(4);
    expect(noticesApi.submit).not.toHaveBeenCalled();
  });

  it('sends the poster and the five fields, then goes back', async () => {
    await renderForm();

    await fillAll();
    await announce();

    await waitFor(() => expect(noticesApi.submit).toHaveBeenCalled());
    expect(noticesApi.submit.mock.calls[0][0]).toEqual({
      posterUrl: mockAsset.url,
      title: 'Gram Eramsahi Kabaddi',
      startDate: todayISO,
      venue: 'ग्राम एरमसाही',
      location: { state: 'CG', district: 'Bilaspur' },
    });
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('asks before announcing one that looks like a repeat, then sends it', async () => {
    noticesApi.submit
      .mockRejectedValueOnce({
        code: 'NOTICE_SIMILAR_EXISTS',
        details: { id: 'n1', title: 'Gram Eramsahi Kabaddi', startDate: `${todayISO}T00:00:00.000Z` },
      })
      .mockResolvedValueOnce({ id: 'n2' });
    await renderForm();

    await fillAll();
    await announce();

    await screen.findByText(/already announced for/i);
    expect(noticesApi.submit.mock.calls[0][0].allowDuplicate).toBeUndefined();

    await fireEvent.press(screen.getByRole('button', { name: 'Announce anyway' }));
    await waitFor(() => expect(noticesApi.submit).toHaveBeenCalledTimes(2));
    expect(noticesApi.submit.mock.calls[1][0].allowDuplicate).toBe(true);
  });

  it('names and links the tournament a poster is already on', async () => {
    noticesApi.submit.mockRejectedValue({
      code: 'NOTICE_POSTER_ALREADY_ANNOUNCED',
      details: { id: 'n9', title: 'पहले से घोषित', startDate: `${todayISO}T00:00:00.000Z` },
    });
    await renderForm();

    await fillAll();
    await announce();

    expect(await screen.findByText(/पहले से घोषित/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'See it' }));
    expect(mockPush).toHaveBeenCalledWith('/notice/n9');
  });
});
