// Ported from frontend/src/lib/liveActions.js (unchanged).
//
// What the scorer taps, in the two shapes every live write needs: the request
// the API expects, and the engine action the console applies locally. The
// endpoint names are the keys of `liveApi` (api/matches.api.js), and the action
// types and payloads are exactly what the backend's routes build from the same
// request — a difference here would show as the panel briefly disagreeing with
// the server.
//
// Undo and the two raid rollbacks carry a `plan` instead of appending: the
// server marks earlier actions undone, so the local log has to as well.
//
// Every descriptor also names its `kind` — its key in the registry below. A
// queued action is saved to this device (`lib/liveStorage.js`) and a function
// cannot be saved, so a restored queue rebuilds its `plan` from the kind.
import { ACTION_TYPES } from '../sports/kabaddi/engine.js';
import { planUndoLast, planUndoLastRaid } from '../sports/kabaddi/rollback.js';

export const liveActions = {
  startClock: () => ({
    kind: 'startClock',
    endpoint: 'clock',
    body: { command: 'start' },
    type: ACTION_TYPES.START_CLOCK,
  }),
  pauseClock: () => ({
    kind: 'pauseClock',
    endpoint: 'clock',
    body: { command: 'pause' },
    type: ACTION_TYPES.PAUSE_CLOCK,
  }),

  // The raider is tapped: the raid clock starts on the server too, so viewers
  // and the big display see it, and the raid-delay penalty is charged for the
  // gap that just ended.
  startRaid: (raiderId) => ({
    kind: 'startRaid',
    endpoint: 'raidStart',
    body: { raiderId },
    type: ACTION_TYPES.START_RAID,
    payload: { raiderId },
  }),
  cancelRaid: () => ({ kind: 'cancelRaid', endpoint: 'raidCancel', type: ACTION_TYPES.CANCEL_RAID }),
  raid: (payload) => ({ kind: 'raid', endpoint: 'raid', body: payload, type: ACTION_TYPES.RAID, payload }),

  // One event endpoint, one action per event type (technical_point, timeout,
  // substitution, injury, self_out).
  event: ({ type, ...payload }) => ({
    kind: 'event',
    endpoint: 'event',
    body: { type, ...payload },
    type,
    payload,
  }),

  nextRaid: (team) => ({
    kind: 'nextRaid',
    endpoint: 'nextRaid',
    body: { team },
    type: ACTION_TYPES.SET_NEXT_RAID,
    payload: { team },
  }),

  // The referee adds time to the half being played: whatever number is called,
  // in seconds. The countdown everybody is watching grows by exactly that.
  //
  // A negative number takes time back off, for an addition the operator has to
  // correct — two minutes given where forty-five seconds were called. The
  // engine clamps a cut to the time the half still has to run.
  extendHalf: (seconds) => ({
    kind: 'extendHalf',
    endpoint: 'extendHalf',
    body: { seconds },
    type: ACTION_TYPES.EXTEND_HALF,
    payload: { seconds },
  }),

  // One more raid after the second half's time is spent, on the referee's word.
  // Exactly one: the raid that follows uses it up.
  lastRaid: () => ({ kind: 'lastRaid', endpoint: 'lastRaid', type: ACTION_TYPES.ALLOW_LAST_RAID }),

  // The five-raid tie-breaker a level match may be decided by. Opening it is
  // the organiser's call and never the engine's; `team` is who raids first,
  // which they decide as they would a toss.
  startTieBreaker: (team) => ({
    kind: 'startTieBreaker',
    endpoint: 'tieBreaker',
    body: team ? { team } : {},
    type: ACTION_TYPES.START_TIE_BREAKER,
    payload: team ? { team } : {},
  }),
  // One raid in it, marked exactly as a match raid is — which is why it carries
  // the same payload as `raid` above.
  tieBreakRaid: (payload) => ({
    kind: 'tieBreakRaid',
    endpoint: 'tieBreakRaid',
    body: payload,
    type: ACTION_TYPES.TIE_BREAK_RAID,
    payload,
  }),

  halfTime: () => ({ kind: 'halfTime', endpoint: 'halfTime', type: ACTION_TYPES.END_HALF }),
  secondHalf: () => ({
    kind: 'secondHalf',
    endpoint: 'secondHalf',
    type: ACTION_TYPES.START_SECOND_HALF,
  }),

  // A normal end leaves the result to the score. A forced one carries the team
  // the organiser chose; the engine works in sides, so the local action takes
  // the side and the request takes the team id, exactly as the route maps them.
  endMatch: ({ forced = false, winnerTeamId = null, winner = null } = {}) => ({
    kind: 'endMatch',
    endpoint: 'end',
    body: forced ? { forced, winnerTeamId } : {},
    type: ACTION_TYPES.END_MATCH,
    payload: forced ? { forced, winner } : {},
  }),

  // The three that take something back answer with the whole new log (plus the
  // bookkeeping only a server needs), so each plan hands the log on.
  undo: () => ({
    kind: 'undo',
    endpoint: 'undo',
    type: 'undo',
    plan: (_setup, actions) => planUndoLast(actions).actions,
  }),
  undoLastRaid: () => ({
    kind: 'undoLastRaid',
    endpoint: 'undoLastRaid',
    type: ACTION_TYPES.UNDO_LAST_RAID,
    plan: (setup, actions, state, at) => planUndoLastRaid(setup, actions, state, at).actions,
  }),
};

// Switching the raider before the raid is recorded: the raid on the mat is
// taken back and the new one started. Both go through the outbox in order, so
// the server sees the same pair. The cancellation starts the gap to the next
// raid again from that instant, so the delay penalty the first start already
// charged is not charged a second time (engine `applyCancelRaid` /
// `applyStartRaid`) unless the scorer really does dawdle again.
export const switchRaider = (raiderId) => [liveActions.cancelRaid(), liveActions.startRaid(raiderId)];

// The plan a restored rollback rebuilds, by kind. Everything else appends, and
// is rebuilt from the action that was saved with it.
//
// A kind this build does not know reads as an append: the engine then refuses
// it (an `undo` is not an engine action) and the item is dropped with a
// rejection, rather than being applied as something it is not.
const ROLLBACK_KINDS = Object.freeze(['undo', 'undoLastRaid']);

export const rollbackPlan = (kind) =>
  ROLLBACK_KINDS.includes(kind) ? liveActions[kind]().plan : null;
