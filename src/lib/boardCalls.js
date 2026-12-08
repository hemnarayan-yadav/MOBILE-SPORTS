// Ported from frontend/src/scoreboard/boardCalls.js — the same calls at the same
// moments; only the imports differ.
//
// The announcer's calls, made by the board itself at the moments they name —
// nobody taps them (the owner's decision, 2026-12-07):
//
//   2nd half start — the second half's clock started for the first time
//   3 minutes      — three minutes left in the second half
//   1 minute       — one minute left in the second half
//   half time      — the first half's clock runs out, or the half is ended early
//   match end      — the second half's clock runs out, or the match is ended early
//
// Speed: nothing here runs on a clock's tick. A running half arms **one**
// timer, for the next call it owes, and re-arms it only when that call is made
// or somebody taps the clock; a stopped clock arms none.
import { useEffect } from 'react';
import { BOARD_PHASES, halfOf } from '../store/boardStore.js';
import { clockElapsedMs, clockRemainingSeconds } from '../utils/format.js';
import { BOARD_CALLS, playCall } from './boardSounds.js';

// The calls a running half owes, by the seconds left when each is made.
const TIMED_CALLS = Object.freeze({
  [BOARD_PHASES.FIRST]: [{ at: 0, call: BOARD_CALLS.HALF_TIME }],
  [BOARD_PHASES.SECOND]: [
    { at: 180, call: BOARD_CALLS.THREE_MINUTES },
    { at: 60, call: BOARD_CALLS.ONE_MINUTE },
    { at: 0, call: BOARD_CALLS.MATCH_END },
  ],
});

// A call this late — the app was in the background and its timer held back —
// is not made: "three minutes" heard with one left is worse than silence.
export const LATE_CALL_MS = 2000;

const halfLength = (state) => state.halfSeconds[halfOf(state.phase)];

/**
 * The next call the running half owes, of those made before `below` seconds
 * are left, and how many milliseconds away it is; null while the clock is
 * stopped or nothing more is owed.
 */
export function nextTimedCall(state, now, below = Infinity) {
  if (!state.clock?.runningSince) return null;
  const remainingMs = halfLength(state) * 1000 - clockElapsedMs(state.clock, now);
  const next = (TIMED_CALLS[state.phase] ?? []).find(
    ({ at }) => at < below && remainingMs > at * 1000,
  );
  return next ? { ...next, inMs: remainingMs - next.at * 1000 } : null;
}

/** The call a tap on the half clock owes: the second half's very first start. */
export function callForClockTap(state) {
  const { phase, clock } = state;
  const fresh = !clock?.runningSince && (clock?.elapsedMs ?? 0) === 0;
  return phase === BOARD_PHASES.SECOND && fresh ? BOARD_CALLS.SECOND_HALF_START : null;
}

/**
 * The call ending the half (or the match) by hand owes — none when its clock
 * has already run out, because the call was made then.
 */
export function callForEnding(state, now) {
  if (clockRemainingSeconds(state.clock, halfLength(state), now) <= 0) return null;
  if (state.phase === BOARD_PHASES.FIRST) return BOARD_CALLS.HALF_TIME;
  if (state.phase === BOARD_PHASES.SECOND) return BOARD_CALLS.MATCH_END;
  return null;
}

/** Makes the running half's calls on time, while the board's sound is on. */
export function useTimedCalls({ phase, clock, halfSeconds, sound }) {
  useEffect(() => {
    if (!sound || !clock?.runningSince) return undefined;
    const state = { phase, clock, halfSeconds };
    let timer = null;
    const arm = (below) => {
      const next = nextTimedCall(state, Date.now(), below);
      if (!next) return;
      const due = Date.now() + next.inMs;
      timer = setTimeout(() => {
        if (Date.now() - due <= LATE_CALL_MS) playCall(next.call);
        arm(next.at);
      }, next.inMs);
    };
    arm(Infinity);
    return () => clearTimeout(timer);
  }, [phase, clock, halfSeconds, sound]);
}
