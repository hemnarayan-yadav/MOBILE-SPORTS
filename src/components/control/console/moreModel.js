// What the console's More sheet offers, and what each of its buttons would do,
// from the engine state — the same conditions the web console puts on the same
// actions (frontend/src/pages/control/LiveConsole.jsx), so a button is never
// offered for a step the engine would refuse. Pure; built when the sheet opens.
import { PHASES, canStartTieBreaker, isHalfComplete } from '../../../sports/kabaddi/engine.js';

const SIDES = ['A', 'B'];
const IN_PLAY = [PHASES.FIRST_HALF, PHASES.SECOND_HALF];

// The seconds one tap adds to, or takes from, the half (the design's ±10 s).
export const TIME_STEP_SECONDS = 10;

// End first half → start second half → end match, as the phase allows. Each is
// a step of the match nobody wants to take by a stray tap, so each is
// confirmed.
function phaseFor(state) {
  if (state.phase === PHASES.FIRST_HALF) return 'endHalf';
  if (state.phase === PHASES.HALF_TIME) return 'startSecondHalf';
  if (state.phase === PHASES.SECOND_HALF || state.phase === PHASES.TIE_BREAKER) return 'endMatch';
  return null;
}

/**
 * @param {object} input
 * @param {object} input.state The engine state.
 * @param {object} input.rules The match's rules.
 * @param {number} input.now Server time, in ms.
 * @param {(key: string, params?: object) => string} input.t
 */
export function buildMoreModel({ state, rules, now, t }) {
  const inPlay = IN_PLAY.includes(state.phase);
  const raidOn = Boolean(state.currentRaid);
  const lastRaid = state.raids.at(-1);
  const level = state.score.A === state.score.B;
  const phase = phaseFor(state);

  const teams = Object.fromEntries(
    SIDES.map((side) => {
      const team = state.teams[side];
      const capped = Boolean(rules.officialTimeoutRules);
      return [
        side,
        {
          technical: inPlay,
          selfOut: inPlay,
          injury: inPlay,
          // The allowance only runs out under the official timeout rule;
          // otherwise the referee grants as many as the game needs.
          timeout: inPlay && !raidOn && !(capped && team.timeoutsUsed >= rules.timeoutsPerHalf),
          timeoutNote: capped
            ? t('console.timeoutsLeft', {
                count: Math.max(0, rules.timeoutsPerHalf - team.timeoutsUsed),
              })
            : t('console.timeoutsTaken', { count: team.timeoutsUsed }),
          // Only a match that opted into the official substitution rule is held
          // to the stoppage window — the same condition the engine enforces.
          substitution:
            team.bench.length > 0 &&
            (rules.officialSubstitutionRule
              ? state.phase === PHASES.HALF_TIME || Boolean(state.activeTimeout)
              : inPlay),
        },
      ];
    }),
  );

  return {
    teams,
    phase: phase ? { key: phase, label: t(`console.${phase}`), enabled: !raidOn } : null,
    // A level second half being ended is the question a tie-breaker answers.
    endsLevel: phase === 'endMatch' && state.phase === PHASES.SECOND_HALF && level,
    time: inPlay,
    lastRaid: inPlay && state.half === 2 && !state.lastRaid && isHalfComplete(state, rules, now),
    tieBreak: canStartTieBreaker(state, rules, now),
    cancelRaid: raidOn,
    undoLastRaid: inPlay && !raidOn && lastRaid?.half === state.half,
    forcedEnd: state.phase !== PHASES.FULL_TIME && !raidOn,
  };
}
