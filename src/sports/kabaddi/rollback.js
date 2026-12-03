// Ported from frontend/src/sports/kabaddi/rollback.js (unchanged).
//
// Ported from backend/src/sports/kabaddi/rollback.js (unchanged).
//
// Undo and the two raid rollbacks mark earlier actions undone rather than
// appending one, so the console has to reach the same log the server will —
// otherwise Undo would be the one button that waits on the network. The
// server's `mark` and `stamp` options are server-only and left unused here.
// Everything below this header is the backend file byte for byte;
// `npm run drift` reports when the backend source has changed.
// Taking back what has already been recorded: the undo of the last action and
// the two raid rollbacks, as pure functions over an action log.
//
// None of the three is a plain "append an action". They mark earlier actions
// undone — nothing is ever deleted — and work out a payload a replay cannot
// reach by itself: the match time to hand back, and the sequence numbers an
// undo of the rollback has to restore. The state always follows from replaying
// the log they return.
//
// Kept apart from the live service because the scorer's console applies the
// same three writes locally before the server answers, and copies this file
// (`frontend/src/sports/kabaddi/rollback.js`, checked by the web app's
// `npm run drift`). Everything a server needs and a browser does not — the
// actor, the undo timestamps, the panel's action id — arrives through `mark`
// and `stamp`, so both callers run the same code.
import { ACTION_TYPES, PHASES, RuleViolation, clockElapsedMs, replay } from './engine.js';

// What an action is marked with when it is taken back, and when it is put back.
const UNDONE = Object.freeze({ undone: true });
const ACTIVE = Object.freeze({ undone: false });

const ROLLBACK_TYPES = [ACTION_TYPES.CANCEL_LAST_RAID, ACTION_TYPES.UNDO_LAST_RAID];

function refuse(condition, code, message) {
  if (!condition) throw new RuleViolation(code, message);
}

// The paired "start raid" of a completed raid, or -1 when the raid was recorded
// without a raider ever being sent in (the API allows that). Scanning back
// stops at the previous raid — completed or taken back — so an earlier raid's
// start can never be mistaken for this one's.
function pairedRaidStartIndex(actions, raidIndex) {
  for (let i = raidIndex - 1; i >= 0; i -= 1) {
    const action = actions[i];
    if (action.undone) continue;
    if (action.type === ACTION_TYPES.START_RAID) return i;
    if (action.type === ACTION_TYPES.RAID || action.type === ACTION_TYPES.CANCEL_RAID) return -1;
  }
  return -1;
}

// The last completed raid, when it can still be taken back. Not while a raider
// is on the mat — that raid has its own Cancel raid — and only from the half
// being played: the time credit belongs to the clock of the half the raid was
// played in, and that clock starts again at the interval, so a raid from an
// earlier half is reached by undoing the end of the half first.
function lastRaidToTakeBack(state, actions) {
  refuse(!state.currentRaid, 'RAID_IN_PROGRESS', 'Finish or cancel the raid in progress first');
  const raidIndex = actions.findLastIndex(
    (action) => !action.undone && action.type === ACTION_TYPES.RAID,
  );
  refuse(raidIndex >= 0, 'NO_RAID_TO_CANCEL', 'There is no completed raid to cancel');
  const raid = state.raids.at(-1);
  refuse(raid.half === state.half, 'RAID_IN_EARLIER_HALF', 'That raid belongs to an earlier half');
  return { raidIndex, startIndex: pairedRaidStartIndex(actions, raidIndex), raid };
}

const markUndone = (actions, undoneIndices, mark) =>
  actions.map((action, i) => (undoneIndices.includes(i) ? { ...action, ...mark } : action));

// Match time the raid spent on the mat: what the scorer's panel timed, when it
// reported a duration; otherwise the server's raid clock, when the raid was
// started on the server; otherwise none.
function raidTimeMs(beforeRaid, raidAction) {
  const reported = raidAction.payload?.durationSeconds;
  if (typeof reported === 'number') return reported * 1000;
  return beforeRaid.currentRaid ? clockElapsedMs(beforeRaid.currentRaid, raidAction.at) : 0;
}

/**
 * Undo of the latest action: it is marked undone, and a rollback action also
 * puts back everything it had taken out.
 *
 * @returns {{ actions: object[], undoneIndex: number, restoredIndices: number[] }}
 */
export function planUndoLast(actions, { mark = UNDONE, restoreMark = ACTIVE } = {}) {
  const undoneIndex = actions.findLastIndex((action) => !action.undone);
  refuse(undoneIndex >= 0, 'NOTHING_TO_UNDO', 'There is nothing to undo');

  const undone = actions[undoneIndex];
  // It recorded the sequence numbers of the actions it took out, so they are
  // made active again and the replay scores them exactly as the first time.
  const restore = new Set(
    ROLLBACK_TYPES.includes(undone.type) ? (undone.payload?.undoneSeqs ?? []) : [],
  );
  const restoredIndices = actions.flatMap((action, i) => (restore.has(action.seq) ? [i] : []));

  return {
    actions: actions.map((action, i) => {
      if (i === undoneIndex) return { ...action, ...mark };
      if (restoredIndices.includes(i)) return { ...action, ...restoreMark };
      return action;
    }),
    undoneIndex,
    restoredIndices,
  };
}

/**
 * Cancel last raid: only the raid and the start that opened it are taken out,
 * everything recorded after them stays, and the half gets back exactly the
 * match time that raid spent on the mat.
 *
 * @returns {{ actions: object[], undoneIndices: number[], action: object }}
 */
export function planCancelLastRaid(setup, actions, state, at, { mark = UNDONE, stamp } = {}) {
  const { raidIndex, startIndex, raid } = lastRaidToTakeBack(state, actions);
  const undoneIndices = startIndex >= 0 ? [startIndex, raidIndex] : [raidIndex];

  // The state as it stood with the raider on the mat, so the raid clock can be
  // read at the instant the raid was recorded. That is exactly the match time
  // the raid spent, because the raid clock is held and released with the match
  // clock, and it is what the half gets back.
  const beforeRaid = replay(setup, actions.slice(0, raidIndex));
  const clockCreditMs = beforeRaid.currentRaid
    ? clockElapsedMs(beforeRaid.currentRaid, actions[raidIndex].at)
    : 0;

  const cancellation = {
    seq: actions.length + 1,
    type: ACTION_TYPES.CANCEL_LAST_RAID,
    payload: {
      raidNumber: raid?.raidNumber ?? null,
      raidingTeam: raid?.raidingTeam ?? null,
      clockCreditMs,
      // What an undo of this cancellation has to put back.
      undoneSeqs: undoneIndices.map((i) => actions[i].seq),
    },
    at,
    undone: false,
    ...stamp,
  };
  return {
    actions: [...markUndone(actions, undoneIndices, mark), cancellation],
    undoneIndices,
    action: cancellation,
  };
}

/**
 * Undo last raid: that raid, the start that opened it and every action recorded
 * after it are taken out, and the match clock goes back to where it stood when
 * the raider went in.
 *
 * @returns {{ actions: object[], undoneIndices: number[], action: object }}
 */
export function planUndoLastRaid(setup, actions, state, at, { mark = UNDONE, stamp } = {}) {
  refuse(
    [PHASES.FIRST_HALF, PHASES.SECOND_HALF].includes(state.phase),
    'NOT_IN_PLAY',
    'The match is not in play',
  );
  const { raidIndex, startIndex, raid } = lastRaidToTakeBack(state, actions);
  const undoneIndices = actions.flatMap((action, i) =>
    !action.undone && (i === startIndex || i >= raidIndex) ? [i] : [],
  );

  // Where the match clock stood when the raider went in.
  const raidAction = actions[raidIndex];
  const beforeRaid = replay(setup, actions.slice(0, raidIndex));
  const raidStartMs = Math.max(
    0,
    clockElapsedMs(beforeRaid.clock, raidAction.at) - raidTimeMs(beforeRaid, raidAction),
  );

  const kept = markUndone(actions, undoneIndices, mark);
  const rolledBack = replay(setup, kept);
  const undo = {
    seq: actions.length + 1,
    type: ACTION_TYPES.UNDO_LAST_RAID,
    payload: {
      raidNumber: raid.raidNumber,
      raidingTeam: raid.raidingTeam,
      // What the clock has counted since the raid began, handed back.
      clockCreditMs: Math.max(0, clockElapsedMs(rolledBack.clock, at) - raidStartMs),
      // What an undo of this action has to put back.
      undoneSeqs: undoneIndices.map((i) => actions[i].seq),
    },
    at,
    undone: false,
    ...stamp,
  };
  return { actions: [...kept, undo], undoneIndices, action: undo };
}
