// Ported from frontend/src/sports/kabaddi/rules.js (unchanged).
//
// Ported from backend/src/sports/kabaddi/rules.js (unchanged).
//
// The rule constants and half lengths the ported engine reads. Everything below
// this header is the backend file byte for byte; `npm run drift` reports when
// the backend source has changed.
// Kabaddi rules configuration. A snapshot of these values is stored on every
// match when it starts, so changing them later never rewrites historical
// matches during replay.
//
// Half lengths and the optional official-rule modules are per-match choices
// (made when the match is scheduled); everything else is a constant of the
// sport.
export const KABADDI_RULES = Object.freeze({
  // Fallback for matches snapshotted before per-half durations existed.
  halfDurationSeconds: 20 * 60,
  firstHalfDurationSeconds: 20 * 60,
  secondHalfDurationSeconds: 20 * 60,
  halves: 2,
  raidClockSeconds: 30,
  playersOnCourt: 7,
  // No cap of its own: every squad player beyond the starting seven may sit on
  // the bench (maxTeamSquadSize − playersOnCourt).
  maxSubstitutes: 18,
  minSquadSize: 7,
  maxTeamSquadSize: 25,
  allOutPoints: 2,
  superTackleBonus: 1,
  superTackleMaxDefenders: 3,
  bonusMinDefenders: 6,
  superRaidMinPoints: 3,
  doOrDieAfterEmptyRaids: 2,
  doOrDieFailPoints: 1,
  // A player who walks out of play (a raider mid-raid, or any player on court)
  // gives the opponent this many points.
  selfOutPoints: 1,
  // How many timeouts a side gets in a half — the official allowance, enforced
  // only where `officialTimeoutRules` is on. A match played without that rule
  // counts timeouts without ever refusing one (see engine.js → applyTimeout).
  timeoutsPerHalf: 2,
  maxSubstitutionsPerMatch: 5,
  maxRaidDurationSeconds: 60,
  // Official timeout rule: how long a called timeout lasts once the rule is on.
  officialTimeoutSeconds: 30,
  // Official raid-delay rule: each full block of this many seconds spent not
  // raiding costs the delaying side one technical point, capped per raid so a
  // forgotten clock cannot decide the match.
  raidDelayPenaltySeconds: 15,
  maxRaidDelayPointsPerRaid: 2,
  // The tie-breaker a level match may be decided by: five raids each, taken in
  // turn. A constant of the format, not a per-match choice — and the tie-breaker
  // itself is never automatic, so a match that is simply tied stays tied unless
  // the organiser starts one (see engine.js → applyStartTieBreaker).
  tieBreakerRaidsPerTeam: 5,
  // Optional official-rule modules. Off by default: a match that does not opt
  // in keeps the behaviour it has always had.
  officialTimeoutRules: false,
  officialRaidDelayRule: false,
  officialSubstitutionRule: false,
  // A new raid may only start while the match clock runs: nobody goes onto
  // the mat during a stoppage. Snapshotted at kick-off like every other rule.
  // Matches started before this rule existed have no such key, read it as off
  // and keep their old behaviour, so their logs replay (and undo) unchanged.
  raidStartRequiresRunningClock: true,
});

// The numeric rules an organiser may change per match, with their accepted
// range. The raid clock is deliberately absent: kabaddi's raid is 30 seconds,
// full stop, so `KABADDI_RULES.raidClockSeconds` above is its single source of
// truth and no match can override it.
export const KABADDI_RULE_LIMITS = Object.freeze({
  firstHalfDurationSeconds: { min: 60, max: 60 * 60 },
  secondHalfDurationSeconds: { min: 60, max: 60 * 60 },
});

// The official-rule modules an organiser may switch on per match.
export const KABADDI_RULE_FLAGS = Object.freeze([
  'officialTimeoutRules',
  'officialRaidDelayRule',
  'officialSubstitutionRule',
]);

export const CONFIGURABLE_RULE_KEYS = Object.freeze(Object.keys(KABADDI_RULE_LIMITS));

// Merges a match's overrides onto the sport defaults. Unset or out-of-range
// values fall back to the default, so a malformed override can never produce a
// match with a zero-length half or an ambiguous rule module.
export function resolveKabaddiRules(overrides) {
  const resolved = { ...KABADDI_RULES };
  for (const key of CONFIGURABLE_RULE_KEYS) {
    const value = overrides?.[key];
    const { min, max } = KABADDI_RULE_LIMITS[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max) {
      resolved[key] = Math.round(value);
    }
  }
  for (const key of KABADDI_RULE_FLAGS) {
    if (typeof overrides?.[key] === 'boolean') resolved[key] = overrides[key];
  }
  return Object.freeze(resolved);
}

// Duration of the given half. The `halfDurationSeconds` fallback keeps matches
// snapshotted before per-half durations replaying exactly as they did.
export function halfDurationSecondsFor(rules, half) {
  const key = half === 2 ? 'secondHalfDurationSeconds' : 'firstHalfDurationSeconds';
  return rules?.[key] ?? rules?.halfDurationSeconds ?? KABADDI_RULES.halfDurationSeconds;
}

export const KABADDI_PLAYING_ROLES = Object.freeze({
  RAIDER: 'raider',
  DEFENDER: 'defender',
  ALL_ROUNDER: 'all_rounder',
});
