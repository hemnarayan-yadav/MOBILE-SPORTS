// Over-the-air updates, put on as soon as they are on the phone (owner,
// 2026-12-07: "forcefully"): when the app is covered and restarted, the screens
// where it never is, and when it looks for an update by itself.

// expo-updates is a native module; under jest it is this mock. `mockNative`
// stands in for its state machine, as Updates.useUpdates() reports it, and
// `native()` below plays one of its events. `mock`-prefixed: the only kind of
// variable a jest.mock factory may reach for.
const mockNative = {
  state: {},
  listeners: new Set(),
  isEnabled: true,
  available: true,
  checkError: null,
};
jest.mock('expo-updates', () => {
  const { useEffect, useState } = require('react');
  return {
    __esModule: true,
    get isEnabled() {
      return mockNative.isEnabled;
    },
    checkForUpdateAsync: jest.fn(async () => {
      if (mockNative.checkError) throw mockNative.checkError;
      return { isAvailable: mockNative.available };
    }),
    fetchUpdateAsync: jest.fn(async () => ({ isNew: true })),
    reloadAsync: jest.fn(async () => {}),
    useUpdates: () => {
      const [state, setState] = useState(mockNative.state);
      useEffect(() => {
        mockNative.listeners.add(setState);
        return () => mockNative.listeners.delete(setState);
      }, []);
      return state;
    },
  };
});

const mockRoute = { segments: ['(tabs)'] };
jest.mock('expo-router', () => ({ useSegments: () => mockRoute.segments }));

import { act, render, renderHook, screen } from '@testing-library/react-native';
import * as Updates from 'expo-updates';
import { AppState } from 'react-native';
import OtaUpdater from '../components/common/OtaUpdater.jsx';
import {
  CONTROL_RESTARTABLE,
  PUBLIC_RESTARTABLE,
  UPDATE_AWAY_MS,
  routeOf,
  useOtaUpdate,
} from '../hooks/useOtaUpdate.js';
import '../i18n/index.js';

const T = Date.parse('2026-12-07T10:00:00.000Z');
const IDLE = { isDownloading: false, isUpdatePending: false, availableUpdate: undefined };
const UPDATE = { updateId: 'u1' };

let appState;
const remove = jest.fn();
jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
  appState = listener;
  return { remove };
});

// Every tree is unmounted again before the next case: one left mounted keeps
// its listeners, and the next case would then measure both.
const mounted = [];

async function mount(restartable = PUBLIC_RESTARTABLE, ...segments) {
  mockRoute.segments = segments.length ? segments : ['(tabs)'];
  const rendered = await renderHook((props) => useOtaUpdate(props.restartable), {
    initialProps: { restartable },
  });
  mounted.push(rendered);
  return rendered;
}

// A move to another screen: expo-router re-renders with the new segments.
async function goTo(rendered, restartable, ...segments) {
  mockRoute.segments = segments;
  await rendered.rerender({ restartable });
}

const native = async (state) => {
  await act(async () => {
    mockNative.state = { ...mockNative.state, ...state };
    mockNative.listeners.forEach((listener) => listener(mockNative.state));
  });
};

const leaveFor = async (ms) => {
  await act(async () => appState('background'));
  jest.setSystemTime(Date.now() + ms);
  await act(async () => appState('active'));
};

beforeEach(() => {
  jest.useFakeTimers({ now: T });
  Object.assign(mockNative, { state: IDLE, isEnabled: true, available: true, checkError: null });
  Updates.checkForUpdateAsync.mockClear();
  Updates.fetchUpdateAsync.mockClear();
  Updates.reloadAsync.mockClear();
  remove.mockClear();
  appState = null;
});

afterEach(async () => {
  while (mounted.length) await mounted.pop().unmount();
  jest.useRealTimers();
});

describe('where an update may restart the app', () => {
  it('names a screen by its place in the app, without groups', () => {
    expect(routeOf(['(tabs)'])).toBe('');
    expect(routeOf(['(tabs)', 'matches'])).toBe('matches');
    expect(routeOf(['match', '[id]'])).toBe('match/[id]');
    expect(routeOf(['match', '[id]', 'setup'])).toBe('match/[id]/setup');
  });

  it('restarts the public app where people read, never where they are busy', () => {
    for (const route of ['', 'matches', 'match/[id]', 'tournament/[id]', 'more']) {
      expect(PUBLIC_RESTARTABLE.has(route)).toBe(true);
    }
    const busy = [
      'auth/login',
      'auth/register',
      'join/[token]',
      'scoreboard',
      'notice/new',
      'user/create-team',
      'captain/squad',
      'dashboard/profile',
    ];
    for (const route of busy) expect(PUBLIC_RESTARTABLE.has(route)).toBe(false);
  });

  it('never restarts KhelScore Control in a match or a form', () => {
    expect(CONTROL_RESTARTABLE.has('')).toBe(true);
    expect(CONTROL_RESTARTABLE.has('tournament/[id]')).toBe(true);
    const busy = [
      'match/[id]',
      'match/[id]/setup',
      'match/new',
      'sign-in',
      'tournament/new',
      'tournament/[id]/add-teams',
      'tournament/[id]/new-team',
    ];
    for (const route of busy) expect(CONTROL_RESTARTABLE.has(route)).toBe(false);
  });
});

describe('an over-the-air update', () => {
  it('restarts the app into an update the moment it is on the phone', async () => {
    const rendered = await mount();
    expect(rendered.result.current).toBe(false);

    await native({ isUpdatePending: true, availableUpdate: UPDATE });

    expect(rendered.result.current).toBe(true);
    expect(Updates.reloadAsync).toHaveBeenCalledTimes(1);
    expect(Updates.reloadAsync).toHaveBeenCalledWith({
      reloadScreenOptions: expect.objectContaining({ fade: true }),
    });
  });

  it('covers the app while it downloads, for 30 seconds at most, then restarts', async () => {
    const rendered = await mount();

    await native({ isDownloading: true, availableUpdate: UPDATE });
    expect(rendered.result.current).toBe(true);
    await act(async () => jest.advanceTimersByTime(29_999));
    expect(rendered.result.current).toBe(true);
    // A slow connection: the person gets the app back.
    await act(async () => jest.advanceTimersByTime(1));
    expect(rendered.result.current).toBe(false);
    expect(Updates.reloadAsync).not.toHaveBeenCalled();

    await native({ isDownloading: false, isUpdatePending: true });
    expect(Updates.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it('waits on the offline scoreboard, and restarts once the person leaves it', async () => {
    const rendered = await mount(PUBLIC_RESTARTABLE, 'scoreboard');

    await native({ isDownloading: true, availableUpdate: UPDATE });
    expect(rendered.result.current).toBe(false);
    await native({ isDownloading: false, isUpdatePending: true });
    expect(rendered.result.current).toBe(false);
    expect(Updates.reloadAsync).not.toHaveBeenCalled();

    await goTo(rendered, PUBLIC_RESTARTABLE, '(tabs)');
    expect(Updates.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it('waits while a sign-in code is on its way', async () => {
    await mount(PUBLIC_RESTARTABLE, 'auth', 'login');
    await native({ isUpdatePending: true, availableUpdate: UPDATE });
    expect(Updates.reloadAsync).not.toHaveBeenCalled();
  });

  it('never restarts KhelScore Control while a match is being scored', async () => {
    const rendered = await mount(CONTROL_RESTARTABLE, 'match', '[id]');

    await native({ isUpdatePending: true, availableUpdate: UPDATE });
    expect(rendered.result.current).toBe(false);
    expect(Updates.reloadAsync).not.toHaveBeenCalled();

    await goTo(rendered, CONTROL_RESTARTABLE, 'tournament', '[id]');
    expect(Updates.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it('gives up for this session when the restart fails', async () => {
    Updates.reloadAsync.mockRejectedValueOnce(new Error('no runtime to reload'));
    const rendered = await mount();

    await native({ isUpdatePending: true, availableUpdate: UPDATE });
    expect(rendered.result.current).toBe(false);
    await goTo(rendered, PUBLIC_RESTARTABLE, '(tabs)', 'matches');
    expect(Updates.reloadAsync).toHaveBeenCalledTimes(1);
  });

  it('looks for one when the app comes back after 15 minutes, not after a quick trip out', async () => {
    await mount();
    expect(Updates.checkForUpdateAsync).not.toHaveBeenCalled();

    await leaveFor(UPDATE_AWAY_MS - 1);
    expect(Updates.checkForUpdateAsync).not.toHaveBeenCalled();

    await leaveFor(UPDATE_AWAY_MS);
    expect(Updates.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(Updates.fetchUpdateAsync).toHaveBeenCalledTimes(1);
  });

  it('downloads nothing when there is nothing new', async () => {
    mockNative.available = false;
    await mount();
    await leaveFor(UPDATE_AWAY_MS);
    expect(Updates.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(Updates.fetchUpdateAsync).not.toHaveBeenCalled();
  });

  it('says nothing when updates are off or the check fails', async () => {
    mockNative.isEnabled = false;
    const disabled = await mount();
    await leaveFor(UPDATE_AWAY_MS);
    expect(Updates.checkForUpdateAsync).not.toHaveBeenCalled();
    await disabled.unmount();
    mounted.pop();

    mockNative.isEnabled = true;
    mockNative.checkError = new Error('offline');
    await mount();
    await leaveFor(UPDATE_AWAY_MS);
    expect(Updates.checkForUpdateAsync).toHaveBeenCalledTimes(1);
    expect(Updates.fetchUpdateAsync).not.toHaveBeenCalled();
  });

  it('stops listening when the app tears down', async () => {
    const rendered = await mount();
    expect(typeof appState).toBe('function');
    await rendered.unmount();
    mounted.pop();
    expect(remove).toHaveBeenCalled();
  });
});

describe('the cover', () => {
  it('tells people the app is updating', async () => {
    mockRoute.segments = ['(tabs)'];
    const rendered = await render(<OtaUpdater restartable={PUBLIC_RESTARTABLE} />);
    mounted.push(rendered);
    expect(screen.queryByTestId('ota-updating')).toBeNull();

    await native({ isDownloading: true, availableUpdate: UPDATE });

    expect(screen.getByText('Updating the app…')).toBeTruthy();
    expect(screen.getByText('The new version opens in a moment.')).toBeTruthy();
  });
});
