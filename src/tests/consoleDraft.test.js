// Ported from frontend/src/tests/consoleDraft.test.js (Vitest → Jest: the test functions are Jest's globals).
//
import {
  bonusAllowed,
  sanitizeDraft,
  draftReducer,
  emptyDraft,
  isEmptyRaid,
  isStopped,
  raidOutcome,
  raidPayload,
  raidSecondsSpent,
} from '../components/live/console/consoleDraft.js';

// The raid the scorer is marking, before Complete raid sends it. These are the
// rules the buttons obey, so they are checked without a screen.

const RULES = { raidClockSeconds: 30, superTackleMaxDefenders: 3, superTackleBonus: 1, bonusMinDefenders: 6 };
const reduce = (draft, ...actions) => actions.reduce(draftReducer, draft);
const stoppedWith = (draft) => ({ ...draft, touched: [], tackled: [] });

describe('the raid draft', () => {
  it('marks nothing until the raid clock is stopped', () => {
    expect(isStopped(emptyDraft)).toBe(false);
    expect(raidOutcome(reduce(emptyDraft, { type: 'toggleTouch', playerId: 'b1' }), 7, RULES)).toBeNull();

    const stopped = reduce(emptyDraft, { type: 'stopClock', durationSeconds: 12 });
    expect(isStopped(stopped)).toBe(true);
    expect(stopped.durationSeconds).toBe(12);
  });

  it('takes the clock back to running, so a stop by mistake costs nothing', () => {
    const draft = reduce(emptyDraft, { type: 'stopClock', durationSeconds: 9 }, { type: 'resumeClock' });
    expect(isStopped(draft)).toBe(false);
  });

  it('counts a touch, a bonus and a super tackle the way the engine does', () => {
    const stopped = reduce(emptyDraft, { type: 'stopClock', durationSeconds: 11 });

    const twoTouches = reduce(
      stopped,
      { type: 'toggleTouch', playerId: 'b1' },
      { type: 'toggleTouch', playerId: 'b2' },
    );
    expect(raidOutcome(twoTouches, 7, RULES)).toEqual({ kind: 'points', points: 2, superTackle: false });

    const withBonus = reduce(twoTouches, { type: 'toggleBonus' });
    expect(raidOutcome(withBonus, 7, RULES)).toEqual({ kind: 'points', points: 3, superTackle: false });

    // Three defenders or fewer: the tackle is a super tackle.
    const tackled = reduce(stopped, { type: 'toggleTackle', playerId: 'b4' });
    expect(raidOutcome(tackled, 7, RULES)).toEqual({ kind: 'tackle', points: 1, superTackle: false, bonusPoint: 0 });
    expect(raidOutcome(tackled, 3, RULES)).toEqual({ kind: 'tackle', points: 2, superTackle: true, bonusPoint: 0 });
  });

  it('keeps a touch and a tackle apart, because one raid has one outcome', () => {
    const stopped = reduce(emptyDraft, { type: 'stopClock', durationSeconds: 8 });
    const touchedThenTackled = reduce(
      stopped,
      { type: 'toggleTouch', playerId: 'b1' },
      { type: 'toggleTackle', playerId: 'b2' },
    );
    expect(touchedThenTackled.touched).toEqual([]);

    const backToTouch = reduce(touchedThenTackled, { type: 'toggleTouch', playerId: 'b1' });
    expect(backToTouch.tackled).toEqual([]);
  });

  // The raider reaches the bonus line, then the corner takes him: his side
  // keeps the bonus, the defence scores the tackle, and he walks out. The
  // panel used to make these two cancel each other, so the point was lost.
  it('keeps a bonus the raider had already taken when he is then caught', () => {
    const caughtAfterBonus = reduce(
      emptyDraft,
      { type: 'stopClock', durationSeconds: 9 },
      { type: 'toggleBonus' },
      { type: 'toggleTackle', playerId: 'b4' },
    );

    expect(caughtAfterBonus.bonus).toBe(true);
    expect(caughtAfterBonus.tackled).toEqual(['b4']);
    // One point each: the tackle to the defence, the bonus to the raiding side.
    expect(raidOutcome(caughtAfterBonus, 7, RULES)).toEqual({
      kind: 'tackle',
      points: 1,
      superTackle: false,
      bonusPoint: 1,
    });
    expect(raidPayload(caughtAfterBonus, 'a1')).toMatchObject({
      bonus: true,
      tackled: true,
      tacklerIds: ['b4'],
      touchedDefenderIds: [],
    });
  });

  it('takes the bonus back when it was marked by mistake, tackle or no tackle', () => {
    const marked = reduce(
      emptyDraft,
      { type: 'stopClock', durationSeconds: 9 },
      { type: 'toggleBonus' },
      { type: 'toggleTackle', playerId: 'b4' },
      { type: 'toggleBonus' },
    );
    expect(marked.bonus).toBe(false);
    expect(raidOutcome(marked, 7, RULES).bonusPoint).toBe(0);
  });

  it('offers the bonus only against a full defence', () => {
    expect(bonusAllowed(6, RULES)).toBe(true);
    expect(bonusAllowed(5, RULES)).toBe(false);
  });

  it('calls a raid with nothing marked an empty raid', () => {
    expect(isEmptyRaid(emptyDraft)).toBe(true);
    expect(isEmptyRaid(reduce(emptyDraft, { type: 'toggleBonus' }))).toBe(false);
    expect(isEmptyRaid(reduce(emptyDraft, { type: 'toggleTouch', playerId: 'b1' }))).toBe(false);
  });

  it('drops a player who has left the court from the raid', () => {
    const draft = reduce(
      emptyDraft,
      { type: 'stopClock', durationSeconds: 5 },
      { type: 'toggleTouch', playerId: 'b1' },
      { type: 'toggleTouch', playerId: 'b2' },
      { type: 'dropPlayer', playerId: 'b1' },
    );
    expect(draft.touched).toEqual(['b2']);
  });

  it('opens one pick mode at a time and closes it when tapped again', () => {
    const out = reduce(emptyDraft, { type: 'setMode', team: 'A', mode: 'out' });
    expect(out.mode).toEqual({ team: 'A', type: 'out', pick: null });
    expect(reduce(out, { type: 'setMode', team: 'A', mode: 'out' }).mode).toBeNull();
    expect(reduce(out, { type: 'setMode', team: 'A', mode: 'sub' }).mode.type).toBe('sub');

    const picked = reduce(
      emptyDraft,
      { type: 'setMode', team: 'B', mode: 'sub' },
      { type: 'pickForSub', playerId: 'b3' },
    );
    expect(picked.mode).toEqual({ team: 'B', type: 'sub', pick: 'b3' });
  });

  // A defender can leave the court after he was marked — another device's sync,
  // or a mid-raid self-out — and the engine refuses a raid that names him.
  it('drops anybody no longer on the defending court', () => {
    const draft = reduce(
      emptyDraft,
      { type: 'stopClock', durationSeconds: 7 },
      { type: 'toggleTouch', playerId: 'b1' },
      { type: 'toggleTouch', playerId: 'b2' },
    );

    const safe = sanitizeDraft(draft, ['b2', 'b3']);
    expect(safe.touched).toEqual(['b2']);
    // With nothing left to score, Complete raid has nothing to promise.
    expect(raidOutcome(sanitizeDraft(draft, ['b5']), 7, RULES)).toBeNull();

    const tackle = reduce(stoppedWith(draft), { type: 'toggleTackle', playerId: 'b4' });
    expect(sanitizeDraft(tackle, ['b1', 'b2']).tackled).toEqual([]);

    // Nothing to drop: the same object, so no render is forced.
    expect(sanitizeDraft(draft, ['b1', 'b2', 'b3'])).toBe(draft);
  });

  it('sends the raid as the one action the engine takes', () => {
    const draft = reduce(
      emptyDraft,
      { type: 'stopClock', durationSeconds: 14 },
      { type: 'toggleTouch', playerId: 'b1' },
      { type: 'toggleBonus' },
    );
    expect(raidPayload(draft, 'a1')).toEqual({
      raiderId: 'a1',
      touchedDefenderIds: ['b1'],
      bonus: true,
      tackled: false,
      tacklerIds: [],
      durationSeconds: 14,
    });
  });

  it('never reports a duration past the raid clock', () => {
    const startedAt = new Date('2026-10-12T10:00:00.000Z');
    const raid = { elapsedMs: 0, runningSince: startedAt };
    const at = (seconds) => startedAt.getTime() + seconds * 1000;

    expect(raidSecondsSpent(raid, 30, at(0))).toBe(0);
    expect(raidSecondsSpent(raid, 30, at(12.7))).toBe(12);
    // A raid left running past the buzzer still reports 30.
    expect(raidSecondsSpent(raid, 30, at(44))).toBe(30);
    expect(raidSecondsSpent(null, 30, at(5))).toBe(0);
  });
});
