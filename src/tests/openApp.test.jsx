// The app open on its home, its matches and every match, and asking for a
// sign-in everywhere else — then opening the page that was asked for (owner,
// 2026-12-04). And how many came and how many of them signed in: each install
// says, once a day, that it was opened.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { router, usePathname } from 'expo-router';
import { useAppVisits } from '../hooks/useAppVisits.js';
import { useGuestScreen } from '../hooks/useGuestScreen.js';
import { isOpenPath, useLoginGate } from '../hooks/useLoginGate.js';
import { istDay, reportAppVisit } from '../lib/appVisits.js';
import { AUTH_STATUS, useAuthStore } from '../store/authStore.js';
import { fakeApi, ok, resetSession } from './helpers.jsx';

const signedOut = () =>
  useAuthStore.setState({ status: AUTH_STATUS.ANONYMOUS, user: null, accessToken: null });
const signedIn = () =>
  useAuthStore.setState({
    status: AUTH_STATUS.AUTHENTICATED,
    user: { id: 'u1' },
    accessToken: 'at',
  });

let api;

beforeEach(() => {
  resetSession();
  jest.clearAllMocks();
});
afterEach(() => api?.restore());

describe('what is open without an account', () => {
  it.each(['/', '/matches', '/more', '/match/m1', '/auth/login', '/auth/register', '/join/abc'])(
    '%s is open',
    (path) => expect(isOpenPath(path)).toBe(true),
  );

  it.each([
    '/tournaments',
    '/rankings',
    '/team/t1',
    '/player/p1',
    '/tournament/t1',
    '/teams',
    '/news',
    '/scoreboard',
    '/dashboard/profile',
  ])('%s asks for a sign-in', (path) => expect(isOpenPath(path)).toBe(false));
});

describe('the sign-in the app asks for', () => {
  it('lets a signed-out visitor stay on a match', async () => {
    signedOut();
    usePathname.mockReturnValue('/match/m1');
    await renderHook(() => useLoginGate());
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('waits until it is known whether somebody is signed in', async () => {
    useAuthStore.setState({ status: AUTH_STATUS.UNKNOWN });
    usePathname.mockReturnValue('/team/t1');
    await renderHook(() => useLoginGate());
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('asks for it on a team page, then opens that team', async () => {
    signedOut();
    usePathname.mockReturnValue('/team/t1');
    await renderHook(() => useLoginGate());
    expect(router.replace).toHaveBeenCalledWith('/auth/login');

    await renderHook(() => useGuestScreen());
    await act(async () => signedIn());
    expect(router.dismissTo).toHaveBeenCalledWith('/');
    expect(router.push).toHaveBeenCalledWith('/team/t1');
  });

  // Replacing the tabs while a tab is mounting crashes Android's renderer: a
  // closed tab goes back to the home tab, with the sign-in on top.
  it('leaves a closed tab for the home tab, with the sign-in on top', async () => {
    signedOut();
    usePathname.mockReturnValue('/tournaments');
    await renderHook(() => useLoginGate());
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith('/');
    expect(router.push).toHaveBeenCalledWith('/auth/login');

    router.push.mockClear();
    await renderHook(() => useGuestScreen());
    await act(async () => signedIn());
    expect(router.push).toHaveBeenCalledWith('/tournaments');
  });

  it('forgets the page once the visitor backs out of the sign-in', async () => {
    signedOut();
    usePathname.mockReturnValue('/rankings');
    const gate = await renderHook(() => useLoginGate());
    // Passing through home on the way to the sign-in forgets nothing.
    usePathname.mockReturnValue('/');
    await gate.rerender();
    usePathname.mockReturnValue('/auth/login');
    await gate.rerender();
    usePathname.mockReturnValue('/');
    await gate.rerender();

    router.push.mockClear();
    await renderHook(() => useGuestScreen());
    await act(async () => signedIn());
    expect(router.dismissTo).toHaveBeenCalledWith('/');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('keeps the page while the visitor goes on to sign up', async () => {
    signedOut();
    usePathname.mockReturnValue('/player/p1');
    const gate = await renderHook(() => useLoginGate());
    for (const path of ['/auth/login', '/auth/register']) {
      usePathname.mockReturnValue(path);
      await gate.rerender();
    }

    await renderHook(() => useGuestScreen());
    await act(async () => signedIn());
    expect(router.push).toHaveBeenCalledWith('/player/p1');
  });
});

describe('counting the visits', () => {
  const NOW = Date.parse('2026-12-04T06:30:00.000Z');
  const DAY = 24 * 60 * 60 * 1000;
  const memory = () => {
    const store = new Map();
    return {
      getItem: async (key) => store.get(key) ?? null,
      setItem: async (key, value) => void store.set(key, value),
    };
  };

  it('tells once a day, and again when somebody signs in that day', async () => {
    const storage = memory();
    const send = jest.fn(async () => {});
    const visit = (fields) => reportAppVisit({ send, storage, now: NOW, ...fields });

    expect(await visit({ signedIn: false })).toBe(true);
    expect(await visit({ signedIn: false })).toBe(false);
    expect(await visit({ signedIn: true })).toBe(true);
    expect(await visit({ signedIn: true })).toBe(false);
    expect(await visit({ signedIn: false, now: NOW + DAY })).toBe(true);

    expect(send).toHaveBeenCalledTimes(3);
    const ids = new Set(send.mock.calls.map(([body]) => body.installId));
    expect(ids.size).toBe(1);
    expect([...ids][0]).toMatch(/^[A-Za-z0-9-]{16,64}$/);
  });

  it('tries again at the next opening when telling failed', async () => {
    const storage = memory();
    const send = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
    await expect(reportAppVisit({ signedIn: false, send, storage, now: NOW })).rejects.toThrow();
    expect(await reportAppVisit({ signedIn: false, send, storage, now: NOW })).toBe(true);
  });

  it('gives a fresh install one id, however many report at once', async () => {
    const storage = memory();
    const send = jest.fn(async () => {});
    await Promise.all([
      reportAppVisit({ signedIn: false, send, storage, now: NOW }),
      reportAppVisit({ signedIn: true, send, storage, now: NOW }),
    ]);
    expect(new Set(send.mock.calls.map(([body]) => body.installId)).size).toBe(1);
  });

  it('counts its days as India does', () => {
    expect(istDay(Date.parse('2026-12-04T18:29:00.000Z'))).toBe('2026-12-04');
    expect(istDay(Date.parse('2026-12-04T18:31:00.000Z'))).toBe('2026-12-05');
  });

  it('is sent by the app once it knows who is there', async () => {
    api = fakeApi(() => ok({ recorded: true }));
    useAuthStore.setState({ status: AUTH_STATUS.UNKNOWN });
    const hook = await renderHook(() => useAppVisits());
    expect(api.calls).toHaveLength(0);

    await act(async () => signedOut());
    await hook.rerender();
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(api.calls[0]).toMatchObject({ method: 'post', url: '/usage/app-visit' });
  });
});
