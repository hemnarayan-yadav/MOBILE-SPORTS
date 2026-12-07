// Google Play's own update flow (owner, 2026-12-07: "forcefully"): always the
// full-screen IMMEDIATE update, asked for at launch and again when the app
// comes back after a while — never the dismissable FLEXIBLE one.

// The Play library, as lib/playUpdates.js hands it over (Jest cannot run the
// dynamic import that loads the real one). `mock`-prefixed: the only kind of
// variable a jest.mock factory may reach for.
const mockPlay = {
  shouldUpdate: true,
  checkError: null,
  checkNeedsUpdate: jest.fn(),
  startUpdate: jest.fn(async () => {}),
};
jest.mock('../lib/playUpdates.js', () => ({
  loadPlayUpdates: async () => ({
    IAUUpdateKind: { FLEXIBLE: 0, IMMEDIATE: 1 },
    default: class {
      checkNeedsUpdate() {
        return mockPlay.checkNeedsUpdate();
      }
      startUpdate(options) {
        return mockPlay.startUpdate(options);
      }
    },
  }),
}));

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';
import { useInAppUpdate } from '../hooks/useInAppUpdate.js';
import { UPDATE_AWAY_MS } from '../hooks/useOtaUpdate.js';

const T = Date.parse('2026-12-07T10:00:00.000Z');
const IMMEDIATE = 1;

let appState;
const remove = jest.fn();
jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
  appState = listener;
  return { remove };
});

const mounted = [];
let platform;

async function mount() {
  const rendered = await renderHook(() => useInAppUpdate());
  mounted.push(rendered);
  return rendered;
}

const leaveFor = async (ms) => {
  await act(async () => appState('background'));
  jest.setSystemTime(Date.now() + ms);
  await act(async () => appState('active'));
};

beforeEach(() => {
  jest.useFakeTimers({ now: T });
  platform = Platform.OS;
  Platform.OS = 'android';
  mockPlay.shouldUpdate = true;
  mockPlay.checkError = null;
  mockPlay.checkNeedsUpdate.mockReset().mockImplementation(async () => {
    if (mockPlay.checkError) throw mockPlay.checkError;
    return { shouldUpdate: mockPlay.shouldUpdate };
  });
  mockPlay.startUpdate.mockClear();
  remove.mockClear();
});

afterEach(async () => {
  while (mounted.length) await mounted.pop().unmount();
  Platform.OS = platform;
  jest.useRealTimers();
});

describe('the Play Store update', () => {
  it('asks for the full-screen update at launch when Play has a newer build', async () => {
    await mount();
    await waitFor(() => expect(mockPlay.startUpdate).toHaveBeenCalledTimes(1));
    expect(mockPlay.startUpdate).toHaveBeenCalledWith({ updateType: IMMEDIATE });
  });

  it('asks again when the app comes back after 15 minutes, not after a quick trip out', async () => {
    await mount();
    await waitFor(() => expect(mockPlay.checkNeedsUpdate).toHaveBeenCalledTimes(1));

    await leaveFor(UPDATE_AWAY_MS - 1);
    expect(mockPlay.checkNeedsUpdate).toHaveBeenCalledTimes(1);

    await leaveFor(UPDATE_AWAY_MS);
    await waitFor(() => expect(mockPlay.startUpdate).toHaveBeenCalledTimes(2));
    expect(mockPlay.startUpdate).toHaveBeenLastCalledWith({ updateType: IMMEDIATE });
  });

  it('asks nothing when the installed build is the newest', async () => {
    mockPlay.shouldUpdate = false;
    await mount();
    await waitFor(() => expect(mockPlay.checkNeedsUpdate).toHaveBeenCalledTimes(1));
    expect(mockPlay.startUpdate).not.toHaveBeenCalled();
  });

  it('stays silent when Play cannot answer — a sideloaded or development build', async () => {
    mockPlay.checkError = new Error('not installed from Play');
    await mount();
    await waitFor(() => expect(mockPlay.checkNeedsUpdate).toHaveBeenCalledTimes(1));
    expect(mockPlay.startUpdate).not.toHaveBeenCalled();
  });

  it('does nothing off Android', async () => {
    Platform.OS = 'ios';
    await mount();
    await leaveFor(UPDATE_AWAY_MS);
    expect(mockPlay.checkNeedsUpdate).not.toHaveBeenCalled();
  });
});
