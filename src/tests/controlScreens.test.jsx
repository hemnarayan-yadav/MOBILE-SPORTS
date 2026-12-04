// KhelScore Control's own screens: signing in with an email and a password,
// who may use the app, and the request a new match is created with.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import SignInScreen from '../components/control/auth/SignInScreen.jsx';
import { TIME_SLOTS, scheduledAt } from '../components/control/match/NewMatchScreen.jsx';
import { isOrganiser } from '../hooks/useControlGate.js';
import i18n from '../i18n/index.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';
import { fail, fakeApi, ok, renderWithQuery, resetSession } from './helpers.jsx';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
  usePathname: () => '/sign-in',
}));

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

async function signIn(email, password) {
  await renderWithQuery(<SignInScreen />);
  await fireEvent.changeText(screen.getByLabelText('Email'), email);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
  await fireEvent.press(screen.getByText('Sign in'));
}

describe('signing in', () => {
  it('sends the email and password, and starts the session it gets back', async () => {
    api = fakeApi(() =>
      ok({
        user: { id: 'u1', name: 'Organiser', role: 'admin' },
        accessToken: 'access',
        refreshToken: 'refresh',
      }),
    );
    await signIn('  admin@example.com ', 'secret-password');

    await waitFor(() => expect(useAuthStore.getState().status).toBe(AUTH_STATUS.AUTHENTICATED));
    expect(api.calls[0]).toMatchObject({
      method: 'post',
      url: '/auth/login',
      body: { identifier: 'admin@example.com', password: 'secret-password' },
    });
  });

  it('sends a player or captain to the KhelScore app instead', async () => {
    api = fakeApi(() => fail(403, 'PASSWORD_AUTH_NOT_ALLOWED'));
    await signIn('player@example.com', 'password');

    expect(await screen.findByText(/KhelScore Control is for tournament organisers/)).toBeTruthy();
    expect(useAuthStore.getState().status).not.toBe(AUTH_STATUS.AUTHENTICATED);
  });
});

describe('who may use the app', () => {
  it('lets in the roles that run competitions, and nobody else', () => {
    expect(['admin', 'manager', 'super_admin'].every((role) => isOrganiser({ role }))).toBe(true);
    expect(['user', 'captain'].some((role) => isOrganiser({ role }))).toBe(false);
    expect(isOrganiser(null)).toBe(false);
  });
});

describe('when a match is played', () => {
  it('offers every quarter of an hour', () => {
    expect(TIME_SLOTS).toHaveLength(96);
    expect(TIME_SLOTS[0]).toBe('00:00');
    expect(TIME_SLOTS.at(-1)).toBe('23:45');
  });

  it('turns the local date and time into the instant the API stores', () => {
    const instant = new Date(scheduledAt('2026-12-05', '18:30'));
    expect([instant.getFullYear(), instant.getMonth(), instant.getDate()]).toEqual([2026, 11, 5]);
    expect([instant.getHours(), instant.getMinutes()]).toEqual([18, 30]);
  });
});
