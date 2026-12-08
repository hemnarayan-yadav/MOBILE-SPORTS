// The announcer's calls the offline scoreboard makes by itself: which call is
// owed when, and the one timer that makes the running half's calls on time.
// The sound module is faked; what it does with a call is boardSounds.test.js.
jest.mock('../lib/boardSounds.js', () => ({
  ...jest.requireActual('../lib/boardSounds.js'),
  playCall: jest.fn(),
}));

import { act, renderHook } from '@testing-library/react-native';
import {
  LATE_CALL_MS,
  callForClockTap,
  callForEnding,
  nextTimedCall,
  useTimedCalls,
} from '../lib/boardCalls.js';
import { BOARD_CALLS, playCall } from '../lib/boardSounds.js';

const T0 = Date.UTC(2026, 11, 8, 10, 0, 0);
const HALVES = { 1: 600, 2: 600 };

// A half with `left` seconds on its clock, running from T0.
const running = (phase, left) => ({
  phase,
  halfSeconds: HALVES,
  clock: { runningSince: T0, elapsedMs: (600 - left) * 1000 },
});
const stopped = (phase, left) => ({
  phase,
  halfSeconds: HALVES,
  clock: { runningSince: null, elapsedMs: (600 - left) * 1000 },
});

describe('which call is owed', () => {
  it('owes the second half three minutes, one minute and match end, in turn', () => {
    expect(nextTimedCall(running('second', 600), T0)).toEqual({
      at: 180,
      call: BOARD_CALLS.THREE_MINUTES,
      inMs: 420_000,
    });
    expect(nextTimedCall(running('second', 600), T0, 180).call).toBe(BOARD_CALLS.ONE_MINUTE);
    expect(nextTimedCall(running('second', 30), T0).call).toBe(BOARD_CALLS.MATCH_END);
  });

  it('owes the first half only half time, and a stopped clock nothing', () => {
    expect(nextTimedCall(running('first', 600), T0)).toEqual({
      at: 0,
      call: BOARD_CALLS.HALF_TIME,
      inMs: 600_000,
    });
    expect(nextTimedCall(stopped('second', 200), T0)).toBeNull();
    expect(nextTimedCall(running('fullTime', 200), T0)).toBeNull();
  });

  it('announces only the second half’s very first start', () => {
    expect(callForClockTap(stopped('second', 600))).toBe(BOARD_CALLS.SECOND_HALF_START);
    expect(callForClockTap(stopped('second', 500))).toBeNull();
    expect(callForClockTap(stopped('first', 600))).toBeNull();
  });

  it('calls a half or a match ended by hand, unless its clock already ran out', () => {
    expect(callForEnding(stopped('first', 100), T0)).toBe(BOARD_CALLS.HALF_TIME);
    expect(callForEnding(stopped('second', 100), T0)).toBe(BOARD_CALLS.MATCH_END);
    expect(callForEnding(stopped('first', 0), T0)).toBeNull();
    expect(callForEnding(stopped('second', 0), T0)).toBeNull();
  });
});

describe('the running half’s timer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(T0);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const watch = (state, sound = true) => renderHook(() => useTimedCalls({ ...state, sound }));
  const wait = (ms) => act(() => jest.advanceTimersByTime(ms));
  const calls = () => playCall.mock.calls.map(([call]) => call);

  it('calls three minutes, one minute and match end, each once and on time', async () => {
    await watch(running('second', 181));
    expect(calls()).toEqual([]);
    await wait(1000);
    expect(calls()).toEqual([BOARD_CALLS.THREE_MINUTES]);
    await wait(119_000);
    expect(calls()).toEqual([BOARD_CALLS.THREE_MINUTES]);
    await wait(1000);
    expect(calls()).toEqual([BOARD_CALLS.THREE_MINUTES, BOARD_CALLS.ONE_MINUTE]);
    await wait(60_000);
    await wait(60_000);
    expect(calls()).toEqual([
      BOARD_CALLS.THREE_MINUTES,
      BOARD_CALLS.ONE_MINUTE,
      BOARD_CALLS.MATCH_END,
    ]);
  });

  it('calls half time as the first half runs out', async () => {
    await watch(running('first', 200));
    await wait(199_000);
    expect(calls()).toEqual([]);
    await wait(1000);
    expect(calls()).toEqual([BOARD_CALLS.HALF_TIME]);
  });

  it('drops a call its app held back, and still makes the next on time', async () => {
    await watch(running('second', 181));
    // The app was in the background: its timer fires a minute late.
    jest.setSystemTime(T0 + 60_000 + LATE_CALL_MS);
    await wait(1000);
    expect(calls()).toEqual([]);
    await wait(60_000);
    expect(calls()).toEqual([BOARD_CALLS.ONE_MINUTE]);
  });

  it('makes no call while the clock is stopped, or with the sound off', async () => {
    await watch(stopped('second', 181));
    await watch(running('second', 181), false);
    await wait(400_000);
    expect(calls()).toEqual([]);
  });
});
