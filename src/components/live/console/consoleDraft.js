// Ported from frontend/src/components/live/console/consoleDraft.js (unchanged).
//
// The raid the scorer is marking, before it is recorded.
//
// One tap on the raider sends `start_raid` and the server's raid clock runs.
// Everything after that — the clock stop that freezes the duration, the touches,
// the tackle, the bonus — is only on this screen until **Complete raid** sends
// it as the single `raid` action the engine takes. Keeping it here, rather than
// as a stream of writes, is what makes the panel usable on a bad connection:
// nothing is sent that the scorer has not finished saying.
//
// A pure module, so the rules below are tested without a screen
// (`src/tests/consoleDraft.test.js`).
import { clockElapsedMs } from '../../../utils/format.js';

/**
 * The seconds the raid clock has counted — what the strip tap freezes as the
 * raid's `durationSeconds`, clamped to the raid clock's own 30 seconds.
 */
export function raidSecondsSpent(currentRaid, raidSeconds, now) {
  if (!currentRaid) return 0;
  const spent = Math.floor(clockElapsedMs(currentRaid, now) / 1000);
  return Math.min(Math.max(0, spent), raidSeconds);
}

/** The draft of a raid nobody has recorded yet, and the pick mode over it. */
export const emptyDraft = Object.freeze({
  // Null while the server's raid clock is still running; the frozen seconds
  // once the scorer has stopped it. This is what `durationSeconds` reports.
  durationSeconds: null,
  touched: [],
  tackled: [],
  bonus: false,
  // Self-out, injury and substitution all pick their player from the raid
  // list, so one mode drives all three: { team, type: 'out'|'inj'|'sub', pick }.
  mode: null,
});

const without = (ids, id) => ids.filter((other) => other !== id);
const toggle = (ids, id) => (ids.includes(id) ? without(ids, id) : [...ids, id]);

export function draftReducer(draft, action) {
  switch (action.type) {
    // The strip was tapped: the raid clock stops and the duration freezes.
    case 'stopClock':
      return { ...draft, durationSeconds: action.durationSeconds };
    // Tapped again: the clock runs on from where it stopped.
    case 'resumeClock':
      return { ...draft, durationSeconds: null };
    // A touch and a tackle are the two outcomes of one raid, never both.
    //
    // The bonus is neither: it is taken on the way in and it stands however the
    // raid ends. A raider who takes the bonus line and is then caught has given
    // his side a point and the defence a point, and walks out — so the bonus
    // survives a tackle here, as it does in the engine (sports/kabaddi).
    case 'toggleTouch':
      return { ...draft, touched: toggle(draft.touched, action.playerId), tackled: [] };
    case 'toggleTackle':
      return { ...draft, tackled: toggle(draft.tackled, action.playerId), touched: [] };
    case 'toggleBonus':
      return { ...draft, bonus: !draft.bonus };
    // A player who has left the court cannot stay named in the raid.
    case 'dropPlayer':
      return {
        ...draft,
        touched: without(draft.touched, action.playerId),
        tackled: without(draft.tackled, action.playerId),
      };
    case 'setMode': {
      const open = draft.mode?.team === action.team && draft.mode?.type === action.mode;
      return { ...draft, mode: open ? null : { team: action.team, type: action.mode, pick: null } };
    }
    case 'pickForSub':
      return { ...draft, mode: { ...draft.mode, pick: action.playerId } };
    case 'clearMode':
      return { ...draft, mode: null };
    // Put back what this device saved for the raid still on the mat.
    case 'restore':
      return action.draft ?? draft;
    case 'reset':
      return emptyDraft;
    default:
      return draft;
  }
}

/**
 * The draft with anybody who is no longer on the defending court dropped from
 * it. The chips refuse an out player, but a player can also leave the court
 * between the mark and the Complete tap — another device's sync, or a mid-raid
 * self-out — and the engine refuses a raid that names him. The same object is
 * returned when there is nothing to drop, so a render is not forced.
 */
export function sanitizeDraft(draft, defendersOnCourt) {
  const onCourt = new Set(defendersOnCourt);
  const touched = draft.touched.filter((id) => onCourt.has(id));
  const tackled = draft.tackled.filter((id) => onCourt.has(id));
  if (touched.length === draft.touched.length && tackled.length === draft.tackled.length) return draft;
  return { ...draft, touched, tackled };
}

/** The raid clock has been stopped, so an outcome can be marked. */
export const isStopped = (draft) => draft.durationSeconds !== null;

/**
 * What the draft scores, by the engine's rules — so the panel promises exactly
 * what the server will record.
 *
 * @param {number} defendersOnCourt How many defenders are on the mat now.
 */
export function raidOutcome(draft, defendersOnCourt, rules) {
  if (!isStopped(draft)) return null;
  if (draft.tackled.length > 0) {
    const superTackle = defendersOnCourt <= rules.superTackleMaxDefenders;
    return {
      kind: 'tackle',
      points: 1 + (superTackle ? rules.superTackleBonus : 0),
      superTackle,
      // Taken before he was caught, and kept: the raiding side scores it even
      // though the raid was lost.
      bonusPoint: draft.bonus ? 1 : 0,
    };
  }
  const points = draft.touched.length + (draft.bonus ? 1 : 0);
  return points > 0 ? { kind: 'points', points, superTackle: false } : null;
}

/** A bonus may only be taken with a full defence (the engine refuses it below). */
export const bonusAllowed = (defendersOnCourt, rules) => defendersOnCourt >= rules.bonusMinDefenders;

/** The body of the one `raid` action this draft becomes. */
export function raidPayload(draft, raiderId) {
  return {
    raiderId,
    touchedDefenderIds: draft.touched,
    bonus: draft.bonus,
    tackled: draft.tackled.length > 0,
    tacklerIds: draft.tackled,
    durationSeconds: draft.durationSeconds,
  };
}

/** An empty raid: the raider came back with nothing, and it needs no Complete. */
export const isEmptyRaid = (draft) =>
  draft.touched.length === 0 && draft.tackled.length === 0 && !draft.bonus;

/**
 * The part of a draft worth keeping on this device, with the raid it belongs
 * to. The pick mode is left out on purpose: an open menu is not work the scorer
 * has done. Returns null when no raid is on the mat, which clears the record.
 */
export const draftRecord = (draft, currentRaid) =>
  currentRaid
    ? {
        raiderId: currentRaid.raider,
        raidNumber: currentRaid.raidNumber,
        touched: draft.touched,
        tackled: draft.tackled,
        bonus: draft.bonus,
        durationSeconds: draft.durationSeconds,
      }
    : null;

/**
 * The draft a saved record restores — but only onto the raid it was marked for:
 * the same raider in the same raid. A later raid by the same player, or a raid
 * that has since been taken back, gets nothing.
 */
export function draftFromRecord(record, currentRaid) {
  if (!record || !currentRaid) return null;
  if (record.raiderId !== currentRaid.raider) return null;
  if (record.raidNumber !== currentRaid.raidNumber) return null;
  return {
    ...emptyDraft,
    touched: record.touched ?? [],
    tackled: record.tackled ?? [],
    bonus: Boolean(record.bonus),
    durationSeconds: record.durationSeconds ?? null,
  };
}
