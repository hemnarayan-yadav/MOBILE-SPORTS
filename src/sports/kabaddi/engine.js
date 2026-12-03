// Ported from frontend/src/sports/kabaddi/engine.js (unchanged).
//
// Ported from backend/src/sports/kabaddi/engine.js (unchanged).
//
// The scorer's console applies every action through these rules locally before
// the server answers, so the panel never waits on the network, and replays the
// actions still queued on top of each server state it receives. Everything
// below this header is the backend file byte for byte: `npm run drift` reports
// when the backend source has changed and this copy must be re-ported.
// Pure Kabaddi scoring engine.
//
// The live match is event-sourced: `setup` (lineups, toss, rules snapshot) plus
// an ordered list of actions fully determines the state. `applyAction` never
// mutates its input, and `replay` rebuilds state from scratch — which is what
// makes "undo last action" exact: drop the action, replay the rest.
//
// Every clock (match, raid and the between-raids delay clock) is stored as
// {running, elapsedMs, runningSince} and advances only by action timestamps, so
// every derived time is a pure function of the log. The raid and delay clocks
// follow the match clock: pausing the match holds both.
//
// Three controller actions exist only to correct or override what the rules
// would do by themselves: `cancel_last_raid`, which records that the last raid
// was taken back (the rollback is the replay without it) and hands the half
// back the time that raid spent; `undo_last_raid`, the same record for a
// rollback that also took back everything after the raid and set the match
// clock back to the raid's start; and `set_next_raid`, a one-off override of
// whose raid is next. None of them changes how a raid is scored.
//
// Three official-rule modules are optional per match and read from the rules
// snapshot: `officialTimeoutRules`, `officialRaidDelayRule` and
// `officialSubstitutionRule`. With all three off the engine behaves exactly as
// it did before they existed.
//
// A level match may be decided by a five-raid tie-breaker, which the organiser
// starts and the engine never does: `start_tie_breaker` opens a phase of its
// own and `tie_break_raid` records each raid in it. Its points are kept apart
// from the match score in `state.tieBreak` and never touch it, so the match
// stays the tie it was played to and every statistic derived from `raids` is
// untouched. The key does not exist until the tie-breaker is started, so every
// match recorded before this rule replays exactly as it did.
//
// Sides are always 'A' and 'B' (match.teamA / match.teamB).

import { KABADDI_RULES, halfDurationSecondsFor } from './rules.js';

export const ACTION_TYPES = Object.freeze({
  START_CLOCK: 'start_clock',
  PAUSE_CLOCK: 'pause_clock',
  START_RAID: 'start_raid',
  CANCEL_RAID: 'cancel_raid',
  RAID: 'raid',
  // Takes back the last completed raid. The rollback itself is a replay without
  // that raid's actions (modules/live-control/live.service.js cancelLastRaid);
  // this action records the cancellation in the log and in the feed, and gives
  // the half back the time the raid spent.
  CANCEL_LAST_RAID: 'cancel_last_raid',
  // Rolls the match back to the moment the last completed raid began: that
  // raid and every action recorded after it are undone (live.service.js
  // undoLastRaid) and this action records it, handing the half back the match
  // time since the raid began. Replayed exactly like `cancel_last_raid`.
  UNDO_LAST_RAID: 'undo_last_raid',
  // The operator's exceptional override of whose raid is next. The automatic
  // turn (the defending side raids next) is untouched: this only changes the
  // side that is up, and the next raid puts the alternation back on its own.
  SET_NEXT_RAID: 'set_next_raid',
  TECHNICAL_POINT: 'technical_point',
  TIMEOUT: 'timeout',
  SUBSTITUTION: 'substitution',
  INJURY: 'injury',
  // A player walks out of play outside the raid's own outcome — a defender, or
  // any player while no raid is on. The raider walking out is a raid outcome
  // instead (`raiderSelfOut` on the raid).
  SELF_OUT: 'self_out',
  END_HALF: 'end_half',
  START_SECOND_HALF: 'start_second_half',
  END_MATCH: 'end_match',
  // The referee adds time to the half being played — two minutes lost to an
  // injury, thirty seconds to a dispute. Any number of seconds, because the
  // referee says a number and the scorer types it.
  EXTEND_HALF: 'extend_half',
  // One more raid after the second half's time is spent, on the referee's
  // word. Exactly one: recording it uses the permission up, and the half is
  // over for good.
  ALLOW_LAST_RAID: 'allow_last_raid',
  // The organiser's two tie-breaker actions: opening the five-raid tie-breaker
  // on a match whose second half ended level, and recording one raid in it.
  START_TIE_BREAKER: 'start_tie_breaker',
  TIE_BREAK_RAID: 'tie_break_raid',
});

export const PHASES = Object.freeze({
  FIRST_HALF: 'first_half',
  HALF_TIME: 'half_time',
  SECOND_HALF: 'second_half',
  // Between the second half and full time, for a match the organiser chose to
  // decide by five raids each. The match clock is spent and stays stopped; only
  // the raid clock runs.
  TIE_BREAKER: 'tie_breaker',
  FULL_TIME: 'full_time',
});

export const RAID_OUTCOMES = Object.freeze({
  SUCCESSFUL: 'successful',
  TACKLED: 'tackled',
  EMPTY: 'empty',
  // The raider walked out of play: out, and the defending side scores.
  SELF_OUT: 'self_out',
});

// Why a technical point was awarded. `raid_delay` is the only machine-set
// reason; everything else is free text typed by the operator.
export const TECHNICAL_REASONS = Object.freeze({
  RAID_DELAY: 'raid_delay',
});

export const EVENT_TYPES = Object.freeze({
  TECHNICAL_POINT: 'technical_point',
  TIMEOUT: 'timeout',
  SUBSTITUTION: 'substitution',
  INJURY: 'injury',
  ALL_OUT: 'all_out',
  RAID_CANCELLED: 'raid_cancelled',
  NEXT_RAID_OVERRIDE: 'next_raid_override',
  SELF_OUT: 'self_out',
  HALF_EXTENDED: 'half_extended',
  LAST_RAID_ALLOWED: 'last_raid_allowed',
  TIE_BREAKER_STARTED: 'tie_breaker_started',
  TIE_BREAKER_DECIDED: 'tie_breaker_decided',
});

export class RuleViolation extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RuleViolation';
    this.code = code;
  }
}

export const COURT_SIDES = Object.freeze({ LEFT: 'left', RIGHT: 'right' });

// Court ends for a state that may predate them: a match already in play when
// this rule shipped keeps replaying, starting from the usual ends.
export function courtSidesOf(state) {
  return state?.courtSides ?? { A: COURT_SIDES.LEFT, B: COURT_SIDES.RIGHT };
}

const SIDES = ['A', 'B'];
const IN_PLAY_PHASES = [PHASES.FIRST_HALF, PHASES.SECOND_HALF];
// Every phase a raider can be sent onto the mat in. The tie-breaker is one of
// them and the two halves are the others, which is why the raid clock, the
// raider tap and Cancel raid are shared rather than written twice.
const RAIDABLE_PHASES = [...IN_PLAY_PHASES, PHASES.TIE_BREAKER];
// Every phase a match can still be abandoned from — in play, at half-time, or
// in a tie-breaker nobody can finish.
const ABANDONABLE_PHASES = [
  PHASES.FIRST_HALF,
  PHASES.HALF_TIME,
  PHASES.SECOND_HALF,
  PHASES.TIE_BREAKER,
];

const otherSide = (side) => (side === 'A' ? 'B' : 'A');

function assert(condition, code, message) {
  if (!condition) throw new RuleViolation(code, message);
}

function clone(value) {
  return structuredClone(value);
}

function toTime(at) {
  return new Date(at).getTime();
}

// Milliseconds on a clock at instant `at`, including the running segment.
// `runningSince` alone decides whether time is accruing, so the same helper
// serves the match clock and the raid clock.
export function clockElapsedMs(clock, at) {
  if (!clock || !clock.runningSince) return clock?.elapsedMs ?? 0;
  return clock.elapsedMs + Math.max(0, toTime(at) - toTime(clock.runningSince));
}

export function halfDurationMsFor(rules, half) {
  return halfDurationSecondsFor(rules, half) * 1000;
}

// The half's time is spent. New raids are refused from this moment; a raid that
// is already under way may still be completed — the buzzer does not cut it off.
export function isHalfExpired(state, rules, at) {
  if (!IN_PLAY_PHASES.includes(state.phase)) return false;
  return clockElapsedMs(state.clock, at) >= halfDurationMsFor(rules, state.half);
}

// The half is over and nothing is left to record, so the operator can end it.
export function isHalfComplete(state, rules, at) {
  return isHalfExpired(state, rules, at) && !state.currentRaid;
}

// Whether the organiser may open the five-raid tie-breaker: the second half's
// time is spent, nobody is on the mat, the scores are level and no tie-breaker
// has been started yet. Derived rather than stored, so the console, the server
// and every viewer answer it the same way without another round trip.
export function canStartTieBreaker(state, rules, at) {
  // A tie-breaker that has been started has moved the phase on, so the phase
  // alone answers whether one is still to come.
  if (state.phase !== PHASES.SECOND_HALF) return false;
  return state.score.A === state.score.B && isHalfComplete(state, rules, at);
}

// The side the tie-breaker decided, or null while it has decided nothing. The
// match score is level either way: the tie-breaker never touches it.
export function tieBreakWinnerSide(state) {
  return state?.tieBreak?.winner ?? null;
}

export function createInitialState(setup) {
  const teams = {};
  for (const side of SIDES) {
    const lineup = setup.teams[side];
    teams[side] = {
      onCourt: [...lineup.starting],
      out: [],
      bench: [...lineup.substitutes],
      emptyRaidStreak: 0,
      // Timeouts left in the half being played, plus the per-half tally the
      // match report is built from.
      timeoutsUsed: 0,
      timeoutsUsedByHalf: { 1: 0, 2: 0 },
      substitutionsUsed: 0,
    };
  }

  return {
    phase: PHASES.FIRST_HALF,
    half: 1,
    clock: { running: false, elapsedMs: 0, runningSince: null },
    score: { A: 0, B: 0 },
    teams,
    // Which end of the court each side defends. The teams change ends at the
    // interval, so this flips once, when the second half starts.
    courtSides: { A: COURT_SIDES.LEFT, B: COURT_SIDES.RIGHT },
    nextRaidingTeam: setup.firstRaidingTeam,
    raidNumber: 0,
    currentRaid: null,
    // The timeout in progress, if any. Cleared as soon as play resumes.
    activeTimeout: null,
    // Time spent between raids while the match clock runs — the basis of the
    // optional raid-delay rule.
    raidDelay: { elapsedMs: 0, runningSince: null },
    raids: [],
    events: [],
  };
}

// The most one call of the referee can add. Ten minutes is already far more
// than anybody adds at once; past that it is a typo, not a decision.
const MAX_EXTENSION_SECONDS = 600;

// The referee's last raid: given once, played once. A state that never asked
// for one carries no key at all, so every match recorded before this rule
// existed replays exactly as it did.
const LAST_RAID = Object.freeze({ ALLOWED: 'allowed', SPENT: 'spent' });

function assertInPlay(state) {
  assert(IN_PLAY_PHASES.includes(state.phase), 'NOT_IN_PLAY', 'The match is not in play');
}

function assertSide(side) {
  assert(SIDES.includes(side), 'INVALID_TEAM', 'Team must be A or B');
}

function halfExpired(state, at) {
  return isHalfExpired(state, state.rules, at);
}

// Whether a raid recorded at `at` began only once the half's time was spent.
// Without a reported duration that is the instant it was recorded, as it has
// always been. A duration the scorer's panel timed places the start that much
// match time earlier, so a raid the panel ran across the buzzer still counts.
function raidStartedAfterBuzzer(state, payload, at) {
  if (!halfExpired(state, at)) return false;
  const durationMs = (payload.durationSeconds ?? 0) * 1000;
  return clockElapsedMs(state.clock, at) - durationMs >= halfDurationMsFor(state.rules, state.half);
}

// Points for a player walking out of play. Matches snapshotted before the rule
// existed read the sport's constant.
function selfOutPointsFor(rules) {
  return rules.selfOutPoints ?? KABADDI_RULES.selfOutPoints;
}

// How many raids each side takes in the tie-breaker. Read the same way, so a
// match snapshotted before the tie-breaker existed can still be given one.
export function tieBreakerRaidsPerTeamFor(rules) {
  return rules?.tieBreakerRaidsPerTeam ?? KABADDI_RULES.tieBreakerRaidsPerTeam;
}

// Freezes the raid clock without ending the raid; the raid stays active.
function holdRaidClock(state, at) {
  const raid = state.currentRaid;
  if (!raid || !raid.runningSince) return;
  raid.elapsedMs += Math.max(0, toTime(at) - toTime(raid.runningSince));
  raid.runningSince = null;
}

function releaseRaidClock(state, at) {
  const raid = state.currentRaid;
  if (!raid || raid.runningSince) return;
  raid.runningSince = at;
}

// The delay clock runs exactly when the match clock runs and nobody is on the
// mat. It is held and released with the match clock, so a timeout, half-time or
// any other stoppage never counts as a delay.
function holdDelayClock(state, at) {
  const delay = state.raidDelay;
  if (!delay?.runningSince) return;
  delay.elapsedMs += Math.max(0, toTime(at) - toTime(delay.runningSince));
  delay.runningSince = null;
}

function releaseDelayClock(state, at) {
  const delay = state.raidDelay;
  if (!delay || delay.runningSince || state.currentRaid) return;
  delay.runningSince = at;
}

// Starts the gap to the next raid from zero. It only accrues while play is
// actually running, which is what makes a replay of the log deterministic.
function resetDelayClock(state, at) {
  state.raidDelay = { elapsedMs: 0, runningSince: state.clock.running ? at : null };
}

// Gives the match clock back time it has already counted — the time a raid that
// is being cancelled spent on the mat. A running clock is rewound by moving
// `runningSince` forward, which is the only way to shift a clock that is still
// accruing; a stopped one by its recorded total. Never goes below zero, and
// `clockElapsedMs` clamps a `runningSince` that ends up in the future.
function creditMatchClock(state, milliseconds) {
  if (!(milliseconds > 0)) return;
  const clock = state.clock;
  if (clock.runningSince) {
    clock.runningSince = new Date(toTime(clock.runningSince) + milliseconds);
    return;
  }
  clock.elapsedMs = Math.max(0, clock.elapsedMs - milliseconds);
}

// Takes time off the match clock — the mirror of `creditMatchClock`, for an
// addition the operator has to correct. A running clock is advanced by moving
// `runningSince` back; a stopped one by its recorded total. The caller clamps
// the amount to the time the half has left, so this never drives the clock past
// the end of the half.
function debitMatchClock(state, milliseconds) {
  if (!(milliseconds > 0)) return;
  const clock = state.clock;
  if (clock.runningSince) {
    clock.runningSince = new Date(toTime(clock.runningSince) - milliseconds);
    return;
  }
  clock.elapsedMs += milliseconds;
}

// The whole seconds the half being played still has to run.
function remainingSecondsInHalf(state, at) {
  const left = halfDurationMsFor(state.rules, state.half) - clockElapsedMs(state.clock, at);
  return Math.max(0, Math.floor(left / 1000));
}

// Stops the match clock, never recording more time than the half is long, and
// holds the raid and delay clocks with it so a paused match cannot burn raid
// time or accrue a delay penalty.
function pauseClock(state, at) {
  holdRaidClock(state, at);
  holdDelayClock(state, at);
  const clock = state.clock;
  if (!clock.running) return;
  clock.elapsedMs = Math.min(clockElapsedMs(clock, at), halfDurationMsFor(state.rules, state.half));
  clock.running = false;
  clock.runningSince = null;
}

function eliminate(team, playerId) {
  team.onCourt = team.onCourt.filter((id) => id !== playerId);
  team.out.push(playerId);
}

// Revives up to `count` players, first out first in.
function revive(team, count) {
  const revived = team.out.splice(0, Math.max(0, count));
  team.onCourt.push(...revived);
  return revived;
}

// `record` is the raid, or the self-out, that emptied a court: the all-out is
// written onto it as well as into the feed.
function applyAllOuts(state, record, at) {
  for (const side of SIDES) {
    const team = state.teams[side];
    if (team.onCourt.length > 0) continue;

    const scoringSide = otherSide(side);
    state.score[scoringSide] += state.rules.allOutPoints;
    record.allOutTeams.push(side);
    record.revived[side].push(...revive(team, team.out.length));
    state.events.push({
      type: EVENT_TYPES.ALL_OUT,
      half: state.half,
      team: side,
      points: state.rules.allOutPoints,
      pointsTo: scoringSide,
      raidNumber: record.raidNumber,
      at,
    });
  }
}

// What a gap of `delayedMs` costs the side about to raid. Kept separate because
// the panel mirrors this one calculation to show a penalty building up before
// the operator starts the raid (frontend hooks/useLiveClock.js).
function raidDelayPointsFor(rules, delayedMs) {
  const step = (rules?.raidDelayPenaltySeconds ?? 0) * 1000;
  if (!rules?.officialRaidDelayRule || step <= 0) return 0;
  return Math.min(Math.floor(Math.max(0, delayedMs) / step), rules.maxRaidDelayPointsPerRaid);
}

// Optional official raid-delay rule: every full `raidDelayPenaltySeconds` the
// raiding side spends not raiding hands the opponent a technical point, up to
// `maxRaidDelayPointsPerRaid`. Measured from the delay clock and the action's
// timestamp only, so undo and replay reproduce it exactly.
function applyRaidDelayPenalty(state, at) {
  const delayedMs = clockElapsedMs(state.raidDelay, at);
  const points = raidDelayPointsFor(state.rules, delayedMs);
  if (points <= 0) return;

  const penalised = state.nextRaidingTeam;
  const opponent = otherSide(penalised);
  state.score[opponent] += points;
  state.events.push({
    type: EVENT_TYPES.TECHNICAL_POINT,
    half: state.half,
    team: opponent,
    points,
    pointsTo: opponent,
    reason: TECHNICAL_REASONS.RAID_DELAY,
    delayedTeam: penalised,
    delaySeconds: Math.floor(delayedMs / 1000),
    at,
  });
}

function validateRaidInput(state, payload, attackingSide) {
  const rules = state.rules;
  const attack = state.teams[attackingSide];
  const defence = state.teams[otherSide(attackingSide)];
  const touched = payload.touchedDefenderIds ?? [];
  const tacklers = payload.tacklerIds ?? [];

  assert(attack.onCourt.includes(payload.raiderId), 'RAIDER_NOT_ON_COURT', 'The raider must be on court');
  if (payload.raiderSelfOut) {
    assert(
      touched.length === 0 && tacklers.length === 0 && !payload.tackled && !payload.bonus,
      'SELF_OUT_WITH_OUTCOME',
      'A raider who walks out scores no touch or bonus and is not tackled',
    );
  }
  assert(new Set(touched).size === touched.length, 'DUPLICATE_PLAYERS', 'A defender can only be touched once');
  assert(
    touched.every((id) => defence.onCourt.includes(id)),
    'DEFENDER_NOT_ON_COURT',
    'Touched defenders must be on court',
  );
  assert(new Set(tacklers).size === tacklers.length, 'DUPLICATE_PLAYERS', 'A tackler can only be listed once');
  assert(
    tacklers.every((id) => defence.onCourt.includes(id)),
    'DEFENDER_NOT_ON_COURT',
    'Tacklers must be on court',
  );
  if (payload.tackled) {
    assert(touched.length === 0, 'TOUCH_WITH_TACKLE', 'Touch points do not count when the raider is tackled');
  } else {
    assert(tacklers.length === 0, 'TACKLERS_WITHOUT_TACKLE', 'Tacklers can only be set for a tackle');
  }
  if (payload.bonus) {
    assert(
      defence.onCourt.length >= rules.bonusMinDefenders,
      'BONUS_NOT_AVAILABLE',
      `A bonus needs at least ${rules.bonusMinDefenders} defenders on court`,
    );
  }
  const duration = payload.durationSeconds ?? null;
  assert(
    duration === null || (duration >= 0 && duration <= rules.maxRaidDurationSeconds),
    'INVALID_DURATION',
    'Raid duration is out of range',
  );
}

// Puts a raider on the mat and starts the raid clock. Refused once the half's
// time is spent: the buzzer stops new raids, not the one already in progress.
// Also refused while the match clock is paused, when the match's rules
// snapshot says so; a raid already on the mat is never affected by a pause.
function applyStartRaid(state, payload, at) {
  if (state.phase === PHASES.TIE_BREAKER) {
    applyStartTieBreakRaid(state, payload, at);
    return;
  }
  assertInPlay(state);
  assert(!state.currentRaid, 'RAID_IN_PROGRESS', 'A raid is already in progress');
  const lastRaid = state.lastRaid === LAST_RAID.ALLOWED;
  assert(
    !halfExpired(state, at) || lastRaid,
    'HALF_EXPIRED',
    'The half is over — no new raid can start',
  );
  // The last raid is played after the buzzer, and a spent half refuses a clock
  // restart — so the referee's permission carries this exemption with it.
  assert(
    !state.rules.raidStartRequiresRunningClock || state.clock.running || lastRaid,
    'CLOCK_PAUSED',
    'The match clock is paused — start the clock before starting a raid',
  );

  const side = state.nextRaidingTeam;
  assert(
    state.teams[side].onCourt.includes(payload.raiderId),
    'RAIDER_NOT_ON_COURT',
    'The raider must be on court',
  );

  // Charged before the raid begins, so the penalty belongs to the gap that
  // caused it rather than to the raid that ended it.
  applyRaidDelayPenalty(state, at);

  state.currentRaid = {
    team: side,
    raider: payload.raiderId,
    raidNumber: state.raidNumber + 1,
    startedAt: at,
    elapsedMs: 0,
    // A raid started while the match clock is paused (possible only in matches
    // whose rules predate `raidStartRequiresRunningClock`) waits with it.
    runningSince: state.clock.running ? at : null,
  };
  state.raidDelay = { elapsedMs: 0, runningSince: null };
}

// Takes back a raid that was started by mistake. Nothing is scored, and the
// gap to the next raid starts again from zero.
function applyCancelRaid(state, at) {
  assert(RAIDABLE_PHASES.includes(state.phase), 'NOT_IN_PLAY', 'The match is not in play');
  assert(state.currentRaid, 'NO_ACTIVE_RAID', 'There is no raid in progress');
  state.currentRaid = null;
  resetDelayClock(state, at);
}

function applyRaid(state, payload, at) {
  assertInPlay(state);
  const rules = state.rules;
  const active = state.currentRaid;
  // A raid already under way always finishes, even after the buzzer: one the
  // server saw start, or one the panel timed and reports with its duration.
  // The last raid the referee allowed is the one case where a raid may also
  // *begin* after it.
  assert(
    active || state.lastRaid === LAST_RAID.ALLOWED || !raidStartedAfterBuzzer(state, payload, at),
    'HALF_EXPIRED',
    'The half is over — end the half to continue',
  );
  if (active) {
    assert(active.raider === payload.raiderId, 'RAIDER_MISMATCH', 'A different raider is on the mat');
  }

  const attackingSide = state.nextRaidingTeam;
  const defendingSide = otherSide(attackingSide);
  validateRaidInput(state, payload, attackingSide);

  const attack = state.teams[attackingSide];
  const defence = state.teams[defendingSide];
  const touched = payload.touchedDefenderIds ?? [];
  const tacklers = payload.tacklerIds ?? [];
  const defendersAtStart = defence.onCourt.length;
  const isDoOrDie = attack.emptyRaidStreak >= rules.doOrDieAfterEmptyRaids;
  const bonusPoint = payload.bonus ? 1 : 0;
  // Timed from the raid clock when one was running, so stats need no input.
  const measured = active
    ? Math.min(Math.round(clockElapsedMs(active, at) / 1000), rules.maxRaidDurationSeconds)
    : null;

  state.raidNumber += 1;
  const raid = {
    raidNumber: state.raidNumber,
    half: state.half,
    raidingTeam: attackingSide,
    raider: payload.raiderId,
    defendersTouched: [],
    // Copied, not the payload's own array: the raid is kept in the state, and
    // a replay walks one working copy, so sharing this would tie every raid in
    // the state to the log it was replayed from.
    tacklers: [...tacklers],
    outcome: RAID_OUTCOMES.EMPTY,
    isDoOrDie,
    touchPoints: 0,
    bonusPoint,
    raidPoints: bonusPoint,
    tacklePoints: 0,
    defendingPoints: 0,
    superRaid: false,
    superTackle: false,
    raiderOut: false,
    allOutTeams: [],
    revived: { A: [], B: [] },
    durationSeconds: payload.durationSeconds ?? measured,
    at,
  };

  if (payload.raiderSelfOut) {
    // Lost like a tackle nobody made: the raider is out, the defending side
    // scores and revives one, and the do-or-die streak ends.
    raid.outcome = RAID_OUTCOMES.SELF_OUT;
    raid.defendingPoints = selfOutPointsFor(rules);
    raid.raiderOut = true;
    eliminate(attack, payload.raiderId);
    raid.revived[defendingSide].push(...revive(defence, 1));
  } else if (payload.tackled) {
    raid.outcome = RAID_OUTCOMES.TACKLED;
    raid.superTackle = defendersAtStart <= rules.superTackleMaxDefenders;
    raid.tacklePoints = 1 + (raid.superTackle ? rules.superTackleBonus : 0);
    raid.defendingPoints = raid.tacklePoints;
    raid.raiderOut = true;
    eliminate(attack, payload.raiderId);
    raid.revived[defendingSide].push(...revive(defence, 1));
  } else if (touched.length + bonusPoint > 0) {
    raid.outcome = RAID_OUTCOMES.SUCCESSFUL;
    raid.defendersTouched = [...touched];
    raid.touchPoints = touched.length;
    raid.raidPoints = touched.length + bonusPoint;
    raid.superRaid = raid.raidPoints >= rules.superRaidMinPoints;
    touched.forEach((id) => eliminate(defence, id));
    raid.revived[attackingSide].push(...revive(attack, touched.length));
  } else if (isDoOrDie) {
    raid.defendingPoints = rules.doOrDieFailPoints;
    raid.raiderOut = true;
    eliminate(attack, payload.raiderId);
    raid.revived[defendingSide].push(...revive(defence, 1));
  }

  // Whatever it scored, the last raid was the last: the permission is spent,
  // and spent is not the same as never given — no second one can follow.
  if (state.lastRaid === LAST_RAID.ALLOWED) state.lastRaid = LAST_RAID.SPENT;

  state.score[attackingSide] += raid.raidPoints;
  state.score[defendingSide] += raid.defendingPoints;
  attack.emptyRaidStreak =
    raid.outcome === RAID_OUTCOMES.EMPTY && !isDoOrDie ? attack.emptyRaidStreak + 1 : 0;

  applyAllOuts(state, raid, at);
  state.raids.push(raid);
  state.currentRaid = null;
  state.nextRaidingTeam = defendingSide;
  resetDelayClock(state, at);
}

// Records that the last completed raid was taken back. The raid's own effects
// are gone before this runs — the replay that produced this state simply left
// its actions out — so there is nothing here to subtract. What is left is what
// a replay cannot work out by itself: the match time the raid consumed, which
// the caller measured from the raid clock and passes in, and the feed entry
// that tells everyone watching what happened.
function applyCancelLastRaid(state, payload, at) {
  assertInPlay(state);
  assert(!state.currentRaid, 'RAID_IN_PROGRESS', 'Finish or cancel the raid in progress first');
  creditMatchClock(state, payload.clockCreditMs ?? 0);
  // The gap to the next raid starts again, as it does after a cancelled start.
  resetDelayClock(state, at);
  state.events.push({
    type: EVENT_TYPES.RAID_CANCELLED,
    half: state.half,
    team: payload.raidingTeam ?? null,
    raidNumber: payload.raidNumber ?? null,
    at,
  });
}

// The operator hands the next raid to a side the automatic turn did not choose.
// Nothing else moves: no points, no players, no clock — and because the next
// completed raid sets `nextRaidingTeam` to its defending side as always, the
// override lasts exactly one raid.
function applySetNextRaid(state, payload, at) {
  assertInPlay(state);
  assertSide(payload.team);
  assert(!state.currentRaid, 'RAID_IN_PROGRESS', 'A raider is already on the mat');
  const previous = state.nextRaidingTeam;
  assert(previous !== payload.team, 'ALREADY_NEXT_RAIDER', 'That side already has the next raid');
  state.nextRaidingTeam = payload.team;
  // The gap so far was the other side's to answer for, so the side just handed
  // the raid does not inherit a delay penalty for it.
  resetDelayClock(state, at);
  state.events.push({
    type: EVENT_TYPES.NEXT_RAID_OVERRIDE,
    half: state.half,
    team: payload.team,
    previousTeam: previous,
    at,
  });
}

function applyTechnicalPoint(state, payload, at) {
  assertInPlay(state);
  assertSide(payload.team);
  state.score[payload.team] += 1;
  state.events.push({
    type: EVENT_TYPES.TECHNICAL_POINT,
    half: state.half,
    team: payload.team,
    points: 1,
    pointsTo: payload.team,
    reason: payload.reason ?? null,
    at,
  });
}

// A timeout stops the clock and is tallied for the half.
//
// The two-per-half allowance belongs to the official timeout rule, not to the
// sport as it is played: a village referee grants as many as the game needs, so
// a match that did not opt in counts them without ever refusing one. With the
// rule on, the cap applies and the timeout also runs for a fixed length, which
// the panel counts down. Either way the clock only restarts when the operator
// says so, and the per-half tally is kept for the match report in both cases.
function applyTimeout(state, payload, at) {
  assertInPlay(state);
  assertSide(payload.team);
  const rules = state.rules;
  const team = state.teams[payload.team];
  assert(
    !rules.officialTimeoutRules || team.timeoutsUsed < rules.timeoutsPerHalf,
    'TIMEOUT_LIMIT',
    'No timeouts left for this half',
  );
  team.timeoutsUsed += 1;
  team.timeoutsUsedByHalf[state.half] = (team.timeoutsUsedByHalf?.[state.half] ?? 0) + 1;
  pauseClock(state, at);
  state.activeTimeout = {
    team: payload.team,
    half: state.half,
    startedAt: at,
    durationSeconds: rules.officialTimeoutRules ? rules.officialTimeoutSeconds : null,
  };
  state.events.push({
    type: EVENT_TYPES.TIMEOUT,
    half: state.half,
    team: payload.team,
    durationSeconds: state.activeTimeout.durationSeconds,
    at,
  });
}

// With the official substitution rule on, a change may only be made while the
// match is stopped for a timeout or the interval; without it, substitutions
// happen in play as they always have.
function assertSubstitutionWindow(state) {
  if (!state.rules.officialSubstitutionRule) {
    assertInPlay(state);
    return;
  }
  assert(
    [...IN_PLAY_PHASES, PHASES.HALF_TIME].includes(state.phase),
    'NOT_IN_PLAY',
    'The match is not in play',
  );
  assert(
    state.phase === PHASES.HALF_TIME || Boolean(state.activeTimeout),
    'SUBSTITUTION_WINDOW_CLOSED',
    'Substitutions are only allowed during a timeout or the interval',
  );
}

function applySubstitution(state, payload, at) {
  assertSubstitutionWindow(state);
  assertSide(payload.team);
  const team = state.teams[payload.team];
  const { playerOutId, playerInId } = payload;

  assert(
    team.substitutionsUsed < state.rules.maxSubstitutionsPerMatch,
    'SUBSTITUTION_LIMIT',
    'No substitutions left',
  );
  assert(team.bench.includes(playerInId), 'PLAYER_NOT_ON_BENCH', 'The incoming player must be on the bench');
  assert(
    state.currentRaid?.raider !== playerOutId,
    'PLAYER_IS_RAIDING',
    'The raider cannot be substituted mid-raid',
  );

  const courtIndex = team.onCourt.indexOf(playerOutId);
  const outIndex = team.out.indexOf(playerOutId);
  assert(courtIndex >= 0 || outIndex >= 0, 'PLAYER_NOT_IN_PLAY', 'The outgoing player is not in play');

  // The substitute takes the exact slot (on court or in the revival queue).
  if (courtIndex >= 0) team.onCourt[courtIndex] = playerInId;
  else team.out[outIndex] = playerInId;
  team.bench = team.bench.filter((id) => id !== playerInId);
  team.bench.push(playerOutId);
  team.substitutionsUsed += 1;

  state.events.push({
    type: EVENT_TYPES.SUBSTITUTION,
    half: state.half,
    team: payload.team,
    playerOut: playerOutId,
    playerIn: playerInId,
    at,
  });
}

function applyInjury(state, payload, at) {
  assertInPlay(state);
  assertSide(payload.team);
  const team = state.teams[payload.team];
  assert(
    [...team.onCourt, ...team.out, ...team.bench].includes(payload.playerId),
    'PLAYER_NOT_IN_LINEUP',
    'The player is not in this lineup',
  );
  state.events.push({
    type: EVENT_TYPES.INJURY,
    half: state.half,
    team: payload.team,
    player: payload.playerId,
    note: payload.note ?? null,
    at,
  });
}

// A player walks out of play: out, the opponent scores and revives one of its
// own, then the all-out rule applies as after a raid. A raid on the mat carries
// on untouched — only the defending side can lose a player this way while it
// lasts (the raider walking out is the raid's own outcome) — and a defender who
// has left can no longer be named as touched or as a tackler in it.
function applySelfOut(state, payload, at) {
  assertInPlay(state);
  assertSide(payload.team);
  const raid = state.currentRaid;
  assert(
    raid?.team !== payload.team,
    'SELF_OUT_DURING_OWN_RAID',
    "The raiding side's player is on the mat — record the raider's self-out with the raid",
  );
  const team = state.teams[payload.team];
  assert(team.onCourt.includes(payload.playerId), 'PLAYER_NOT_ON_COURT', 'The player must be on court');

  const opponent = otherSide(payload.team);
  const points = selfOutPointsFor(state.rules);
  const event = {
    type: EVENT_TYPES.SELF_OUT,
    half: state.half,
    team: payload.team,
    player: payload.playerId,
    points,
    pointsTo: opponent,
    raidNumber: raid?.raidNumber ?? null,
    allOutTeams: [],
    revived: { A: [], B: [] },
    at,
  };
  eliminate(team, payload.playerId);
  state.score[opponent] += points;
  event.revived[opponent].push(...revive(state.teams[opponent], 1));
  state.events.push(event);
  applyAllOuts(state, event, at);
}

function applyStartClock(state, at) {
  assertInPlay(state);
  assert(!state.clock.running, 'CLOCK_RUNNING', 'The clock is already running');
  assert(!halfExpired(state, at), 'HALF_EXPIRED', 'The half is over — end the half to continue');
  state.clock.running = true;
  state.clock.runningSince = at;
  releaseRaidClock(state, at);
  // Play is on again: the timeout is over and the gap to the next raid counts.
  state.activeTimeout = null;
  releaseDelayClock(state, at);
}

function applyPauseClock(state, at) {
  assertInPlay(state);
  assert(state.clock.running, 'CLOCK_STOPPED', 'The clock is not running');
  pauseClock(state, at);
}

// Ends the first half and parks the match in the interval. Nothing is timed
// here: the match waits in half-time until the operator starts the second half.
/**
 * More time in the half being played — or less, when too much was given.
 *
 * The referee's two minutes are given by handing the match clock back what it
 * has already counted — the same mechanism a cancelled raid uses, and the only
 * one that works on a clock that is still running. The half's own length is
 * never rewritten: it belongs to the match's rules snapshot, which the state
 * does not own, and every screen counts down from it. So the countdown grows
 * by exactly the seconds given, which is what everyone at the ground sees.
 *
 * Added after the buzzer, this un-expires the half: play goes on, which is the
 * whole point of the referee's call.
 *
 * A negative number takes time back off, for the commonest mistake there is:
 * two minutes added when the referee called forty-five seconds. A cut can only
 * take what the half still has to run, and the event records what was actually
 * taken rather than what was asked for — so the log replays to the same clock
 * on every screen. The worst a cut can do is bring the half to its end; it can
 * never push the clock past it, and it can never reach into a half already
 * played.
 */
function applyExtendHalf(state, payload, at) {
  assertInPlay(state);
  const seconds = payload.seconds;
  assert(
    Number.isInteger(seconds) && seconds !== 0 && Math.abs(seconds) <= MAX_EXTENSION_SECONDS,
    'INVALID_EXTENSION',
    `Add or take between 1 and ${MAX_EXTENSION_SECONDS} seconds`,
  );
  const applied = seconds > 0 ? seconds : -Math.min(-seconds, remainingSecondsInHalf(state, at));
  assert(applied !== 0, 'NOTHING_TO_CUT', 'The half has no time left to take off');
  if (applied > 0) creditMatchClock(state, applied * 1000);
  else debitMatchClock(state, -applied * 1000);
  state.events.push({
    type: EVENT_TYPES.HALF_EXTENDED,
    half: state.half,
    seconds: applied,
    at,
  });
}

/**
 * One more raid after the second half's time is spent.
 *
 * Village matches finish on a last raid the referee calls for; the rule book
 * does not have one, so it is never automatic — somebody has to say it, and
 * that is what this action records. It is the second half's alone: the first
 * half ends and is played out after the interval.
 *
 * The permission is spent by the raid that follows (`applyRaid`), so there is
 * never a second one, and cancelling a raider who was sent in leaves it
 * standing — nothing was recorded, so nothing was used.
 */
function applyAllowLastRaid(state, payload, at) {
  assertInPlay(state);
  assert(state.half === 2, 'LAST_RAID_SECOND_HALF_ONLY', 'A last raid belongs to the second half');
  assert(halfExpired(state, at), 'HALF_NOT_OVER', 'The half still has time to play');
  assert(!state.currentRaid, 'RAID_IN_PROGRESS', 'A raid is already in progress');
  assert(
    !state.lastRaid,
    'LAST_RAID_ALREADY_ALLOWED',
    state.lastRaid === LAST_RAID.SPENT
      ? 'The last raid has been played'
      : 'The last raid has already been allowed',
  );
  state.lastRaid = LAST_RAID.ALLOWED;
  state.events.push({ type: EVENT_TYPES.LAST_RAID_ALLOWED, half: state.half, at });
}

/**
 * The five-raid tie-breaker, opened by the organiser on a match that ended
 * level.
 *
 * It is never automatic: a tied match stays tied unless somebody asks for this,
 * because most matches here are allowed to end level and only a knockout needs
 * deciding. The match clock is spent and stays stopped; only the raid clock
 * runs from here.
 *
 * Both sides field their seven again. Nobody is sent out in a tie-breaker, so
 * the revival queue is emptied once, here, and never filled again — and an undo
 * replays the log without this action, which brings the courts back exactly as
 * the second half left them.
 *
 * `team` is who raids first, which the organiser decides as they would a toss;
 * without one the side that raided first in the match raids first again.
 */
function applyStartTieBreaker(state, payload, at) {
  // One tie-breaker per match follows from the phase: starting one moves the
  // match out of the second half, and nothing moves it back.
  assert(state.phase === PHASES.SECOND_HALF, 'INVALID_PHASE', 'A tie-breaker follows the second half');
  assert(!state.currentRaid, 'RAID_IN_PROGRESS', 'Finish the raid in progress first');
  // The buzzer is deliberately not required. `end_match` does not require it
  // either — a referee may call a match level before the clock runs out, and a
  // console that only offered the tie-breaker after the buzzer left those
  // matches tied with no way back, because a completed match takes no live
  // write at all. The engine trusts the organiser here exactly as far as it
  // already trusts them to end the match; what it will not do is start one on a
  // match that is not level.
  assert(
    state.score.A === state.score.B,
    'MATCH_NOT_TIED',
    'Only a level match is decided by a tie-breaker',
  );
  if (payload.team !== undefined) assertSide(payload.team);

  pauseClock(state, at);
  state.phase = PHASES.TIE_BREAKER;
  state.activeTimeout = null;
  state.raidDelay = { elapsedMs: 0, runningSince: null };
  for (const side of SIDES) {
    const team = state.teams[side];
    team.onCourt = [...team.onCourt, ...team.out];
    team.out = [];
    team.emptyRaidStreak = 0;
  }
  state.nextRaidingTeam = payload.team ?? state.firstRaidingTeam;
  // Kept apart from `score` on purpose: the match was tied and stays tied, so
  // nothing derived from the match score — the points table, the team and
  // player statistics, the rankings — can be moved by a tie-breaker.
  state.tieBreak = {
    raidsPerTeam: tieBreakerRaidsPerTeamFor(state.rules),
    score: { A: 0, B: 0 },
    raidsTaken: { A: 0, B: 0 },
    raids: [],
    suddenDeath: false,
    winner: null,
  };
  state.events.push({
    type: EVENT_TYPES.TIE_BREAKER_STARTED,
    half: state.half,
    team: state.nextRaidingTeam,
    raidsPerTeam: state.tieBreak.raidsPerTeam,
    at,
  });
}

function assertTieBreakOpen(state) {
  assert(state.phase === PHASES.TIE_BREAKER, 'NOT_IN_TIE_BREAKER', 'The match is not in a tie-breaker');
  assert(!state.tieBreak.winner, 'TIE_BREAKER_DECIDED', 'The tie-breaker has already been decided');
}

// A raider sent onto the mat in the tie-breaker. `start_raid` reaches this by
// phase, so the console's raider tap, the raid clock and Cancel raid are the
// ones the match itself uses rather than a second set.
function applyStartTieBreakRaid(state, payload, at) {
  assertTieBreakOpen(state);
  assert(!state.currentRaid, 'RAID_IN_PROGRESS', 'A raid is already in progress');
  const side = state.nextRaidingTeam;
  assert(
    state.teams[side].onCourt.includes(payload.raiderId),
    'RAIDER_NOT_ON_COURT',
    'The raider must be on court',
  );
  // The match clock is spent and stays stopped here, so the raid clock runs on
  // its own from the moment the raider goes in.
  state.currentRaid = {
    team: side,
    raider: payload.raiderId,
    raidNumber: state.tieBreak.raids.length + 1,
    startedAt: at,
    elapsedMs: 0,
    runningSince: at,
  };
}

/**
 * One tie-breaker raid.
 *
 * It is marked exactly as a match raid is — the same raider, touches, bonus and
 * tackle — and validated by the same `validateRaidInput`, so the console needs
 * no second way of marking a raid. What it does with the result is different,
 * and deliberately much smaller: the raiding side scores its touches and bonus,
 * a successful tackle or a raider who walks out gives the defending side one
 * point, and nothing else happens. Nobody is eliminated or revived, there is no
 * all-out, no super tackle, no super raid and no do-or-die, and the points go
 * to `state.tieBreak.score` rather than to the match score.
 */
function applyTieBreakRaid(state, payload, at) {
  assertTieBreakOpen(state);
  const rules = state.rules;
  const active = state.currentRaid;
  if (active) {
    assert(active.raider === payload.raiderId, 'RAIDER_MISMATCH', 'A different raider is on the mat');
  }

  const attackingSide = state.nextRaidingTeam;
  const defendingSide = otherSide(attackingSide);
  validateRaidInput(state, payload, attackingSide);

  const touched = payload.touchedDefenderIds ?? [];
  const bonusPoint = payload.bonus ? 1 : 0;
  // Timed from the raid clock when one was running, exactly as a match raid is.
  const measured = active
    ? Math.min(Math.round(clockElapsedMs(active, at) / 1000), rules.maxRaidDurationSeconds)
    : null;

  const tieBreak = state.tieBreak;
  const raid = {
    raidNumber: tieBreak.raids.length + 1,
    raidingTeam: attackingSide,
    raider: payload.raiderId,
    defendersTouched: [],
    tacklers: [...(payload.tacklerIds ?? [])],
    outcome: RAID_OUTCOMES.EMPTY,
    touchPoints: 0,
    bonusPoint,
    // A bonus taken on the way in stands however the raid ends, as it does in a
    // match raid.
    raidPoints: bonusPoint,
    tacklePoints: 0,
    defendingPoints: 0,
    durationSeconds: payload.durationSeconds ?? measured,
    at,
  };

  if (payload.raiderSelfOut) {
    raid.outcome = RAID_OUTCOMES.SELF_OUT;
    raid.defendingPoints = selfOutPointsFor(rules);
  } else if (payload.tackled) {
    // One point, whatever the defence is down to: nobody is out in a
    // tie-breaker, so there is no super tackle to earn.
    raid.outcome = RAID_OUTCOMES.TACKLED;
    raid.tacklePoints = 1;
    raid.defendingPoints = 1;
  } else if (touched.length + bonusPoint > 0) {
    raid.outcome = RAID_OUTCOMES.SUCCESSFUL;
    raid.defendersTouched = [...touched];
    raid.touchPoints = touched.length;
    raid.raidPoints = touched.length + bonusPoint;
  }

  tieBreak.score[attackingSide] += raid.raidPoints;
  tieBreak.score[defendingSide] += raid.defendingPoints;
  tieBreak.raidsTaken[attackingSide] += 1;
  tieBreak.raids.push(raid);
  state.currentRaid = null;
  state.nextRaidingTeam = defendingSide;
  settleTieBreak(state, at);
}

// Whether the tie-breaker has decided anything yet.
//
// Both sides must have taken the same number of raids — a lead halfway through
// one side's turn is not a lead — and at least the full set each. Level after
// that is sudden death: the raids simply go on, in pairs, until a pair ends
// with one side ahead.
function settleTieBreak(state, at) {
  const tieBreak = state.tieBreak;
  const { A, B } = tieBreak.raidsTaken;
  if (A !== B || A < tieBreak.raidsPerTeam) return;
  if (tieBreak.score.A === tieBreak.score.B) {
    tieBreak.suddenDeath = true;
    return;
  }
  tieBreak.suddenDeath = false;
  tieBreak.winner = tieBreak.score.A > tieBreak.score.B ? 'A' : 'B';
  state.events.push({
    type: EVENT_TYPES.TIE_BREAKER_DECIDED,
    half: state.half,
    team: tieBreak.winner,
    score: { ...tieBreak.score },
    at,
  });
}

function applyEndHalf(state, at) {
  assert(state.phase === PHASES.FIRST_HALF, 'INVALID_PHASE', 'Only the first half can be ended');
  assert(!state.currentRaid, 'RAID_IN_PROGRESS', 'Finish the raid in progress first');
  pauseClock(state, at);
  state.phase = PHASES.HALF_TIME;
  state.activeTimeout = null;
  state.raidDelay = { elapsedMs: 0, runningSince: null };
}

// Starts the second half on the operator's word. The teams change ends and each
// side's timeout allowance starts again; scores, players on court, players out
// and the bench all carry over untouched from the end of the first half.
function applyStartSecondHalf(state) {
  assert(state.phase === PHASES.HALF_TIME, 'INVALID_PHASE', 'The second half starts after half-time');
  state.phase = PHASES.SECOND_HALF;
  state.half = 2;
  state.clock = { running: false, elapsedMs: 0, runningSince: null };
  state.currentRaid = null;
  state.activeTimeout = null;
  state.raidDelay = { elapsedMs: 0, runningSince: null };
  const ends = courtSidesOf(state);
  state.courtSides = { A: ends.B, B: ends.A };
  state.nextRaidingTeam = otherSide(state.firstRaidingTeam);
  for (const side of SIDES) {
    state.teams[side].emptyRaidStreak = 0;
    state.teams[side].timeoutsUsed = 0;
  }
}

// A forced end carries the winner the organiser chose (`winner`, a side). It is
// kept beside the score, which stays exactly as played; a normal end leaves the
// result to the score, as it always has. A match abandoned early (weather, a
// walk-off) is ended by force from any phase before full time; only the normal
// end still waits for the second half.
function applyEndMatch(state, payload, at) {
  if (payload.forced) {
    assert(ABANDONABLE_PHASES.includes(state.phase), 'INVALID_PHASE', 'The match has already ended');
  } else {
    assert(
      [PHASES.SECOND_HALF, PHASES.TIE_BREAKER].includes(state.phase),
      'INVALID_PHASE',
      'The match ends after the second half',
    );
  }
  assert(!state.currentRaid, 'RAID_IN_PROGRESS', 'Finish the raid in progress first');
  if (payload.forced) {
    assertSide(payload.winner);
    state.result = { winner: payload.winner, forced: true };
  }
  pauseClock(state, at);
  state.phase = PHASES.FULL_TIME;
  state.activeTimeout = null;
  state.raidDelay = { elapsedMs: 0, runningSince: null };
}

const HANDLERS = {
  [ACTION_TYPES.START_CLOCK]: (state, _payload, at) => applyStartClock(state, at),
  [ACTION_TYPES.PAUSE_CLOCK]: (state, _payload, at) => applyPauseClock(state, at),
  [ACTION_TYPES.START_RAID]: applyStartRaid,
  [ACTION_TYPES.CANCEL_RAID]: (state, _payload, at) => applyCancelRaid(state, at),
  [ACTION_TYPES.RAID]: applyRaid,
  [ACTION_TYPES.CANCEL_LAST_RAID]: applyCancelLastRaid,
  [ACTION_TYPES.UNDO_LAST_RAID]: applyCancelLastRaid,
  [ACTION_TYPES.SET_NEXT_RAID]: applySetNextRaid,
  [ACTION_TYPES.TECHNICAL_POINT]: applyTechnicalPoint,
  [ACTION_TYPES.TIMEOUT]: applyTimeout,
  [ACTION_TYPES.SUBSTITUTION]: applySubstitution,
  [ACTION_TYPES.INJURY]: applyInjury,
  [ACTION_TYPES.SELF_OUT]: applySelfOut,
  [ACTION_TYPES.EXTEND_HALF]: applyExtendHalf,
  [ACTION_TYPES.ALLOW_LAST_RAID]: applyAllowLastRaid,
  [ACTION_TYPES.START_TIE_BREAKER]: applyStartTieBreaker,
  [ACTION_TYPES.TIE_BREAK_RAID]: applyTieBreakRaid,
  [ACTION_TYPES.END_HALF]: (state, _payload, at) => applyEndHalf(state, at),
  [ACTION_TYPES.START_SECOND_HALF]: (state) => applyStartSecondHalf(state),
  [ACTION_TYPES.END_MATCH]: applyEndMatch,
};

// Rules and the first raiding team travel with the state so handlers stay pure
// functions of (state, action).
function withContext(state, setup) {
  return { ...state, rules: setup.rules, firstRaidingTeam: setup.firstRaidingTeam };
}

function withoutContext({ rules: _rules, firstRaidingTeam: _first, ...state }) {
  return state;
}

// The one place an action's rules run. The handler mutates the state it is
// handed, so who owns that state decides whether the caller is pure: the two
// exports below answer that differently, and nothing else may call this.
function runHandler(state, action) {
  const handler = HANDLERS[action.type];
  assert(handler, 'UNKNOWN_ACTION', `Unknown action "${action.type}"`);
  handler(state, action.payload ?? {}, action.at);
}

/**
 * Rules that apply to a **new** write and never to a replay.
 *
 * `applyAction` cannot hold a rule like this. A replay has to be able to
 * rebuild every log that was ever accepted, so a rule added after a match was
 * played would make that match unreadable — its state could not be built at
 * all, and nothing it recorded could be shown. So the write path asks this
 * first (live.service.js → recordActionStep) and the replay path never does:
 * matches played before the rule keep their result, and no new match can be
 * recorded against it.
 *
 * The one rule here: **both sides take all five raids.** A lead only means
 * something once the same number of raids has been taken on each side — 5–4
 * with a raid still in hand is not a result — so a match may not be ended out
 * of an undecided tie-breaker, which used to throw the whole set away in
 * silence. A forced end is exempt: it names the winner by hand and exists for
 * exactly the match that cannot be finished.
 */
export function assertWritable(state, action) {
  if (action.type !== ACTION_TYPES.END_MATCH || action.payload?.forced) return;
  if (state.phase !== PHASES.TIE_BREAKER) return;
  assert(
    state.tieBreak?.winner,
    'TIE_BREAKER_NOT_DECIDED',
    'Both sides take all five raids before the tie-breaker decides anything',
  );
}

// Pure: the caller's state is cloned first and handed back untouched, which is
// what lets a rollback plan hold on to earlier states and compare them.
export function applyAction(state, action, setup) {
  const next = withContext(clone(state), setup);
  runHandler(next, action);
  return withoutContext(next);
}

// One working copy for the whole log, mutated in place.
//
// Going through `applyAction` per action would clone the state n times, and the
// state carries `raids` and `events`, which grow with the match — so a replay
// of n actions cost O(n^2) and a 500-raid match took a second to rebuild. The
// copy below is made here (`createInitialState` is already fresh), is never
// handed to anything but the handlers, and leaves only as the finished state,
// so no caller can observe an intermediate one. A handler that throws takes the
// whole replay with it, exactly as the fold did.
export function replay(setup, actions) {
  const working = withContext(createInitialState(setup), setup);
  for (const action of actions) {
    if (action.undone) continue;
    runHandler(working, action);
  }
  return withoutContext(working);
}

// The side that won: the organiser's choice when the match was ended by force,
// the score otherwise. Null for a tie.
export function winnerSide(state) {
  if (state.result?.forced) return state.result.winner;
  if (state.score.A === state.score.B) return null;
  return state.score.A > state.score.B ? 'A' : 'B';
}
