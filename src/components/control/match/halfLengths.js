// A match's two half lengths as the organiser picks them (whole minutes) and as
// the API keeps them (`ruleOverrides`, in seconds) — the same mapping the
// website's match form makes (frontend MatchPages.jsx `MatchForm`).
import { minutesOf } from '../../live/console/preMatch.js';
import { MATCH_RULE_DEFAULTS, MATCH_RULE_LIMITS } from '../../../utils/constants.js';

const SECONDS_PER_MINUTE = 60;

// Every length a half may have, shortest first.
export const HALF_MINUTE_CHOICES = Array.from(
  { length: MATCH_RULE_LIMITS.halfMinutes.max - MATCH_RULE_LIMITS.halfMinutes.min + 1 },
  (_, index) => MATCH_RULE_LIMITS.halfMinutes.min + index,
);

export const DEFAULT_HALVES = Object.freeze({
  first: MATCH_RULE_DEFAULTS.firstHalfMinutes,
  second: MATCH_RULE_DEFAULTS.secondHalfMinutes,
});

/** The halves a match is set to play, in minutes; the defaults when it names none. */
export function halvesOf(rules) {
  const first = rules?.firstHalfDurationSeconds ?? rules?.halfDurationSeconds;
  const second = rules?.secondHalfDurationSeconds ?? rules?.halfDurationSeconds;
  return {
    first: first ? minutesOf(first) : DEFAULT_HALVES.first,
    second: second ? minutesOf(second) : DEFAULT_HALVES.second,
  };
}

/** The `ruleOverrides` that set both halves, as the API takes them. */
export const halfRuleOverrides = ({ first, second }) => ({
  firstHalfDurationSeconds: first * SECONDS_PER_MINUTE,
  secondHalfDurationSeconds: second * SECONDS_PER_MINUTE,
});
