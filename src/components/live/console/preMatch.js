// Ported from frontend/src/components/live/console/preMatch.js (unchanged).
//
// What a match is still waiting for before it can be started, and the lengths
// it will be played to — read from the control view the console already has,
// by both the web console's pre-match screen and the mobile Control app's.
import { KABADDI_RULES } from '../../../sports/kabaddi/rules.js';

// The toss and both starting sevens, as `[key, done]` pairs in the order the
// screen lists them. Start stays out of reach until every one is done.
export function preMatchChecks(match) {
  const startingSeven = (teamId) =>
    (match?.lineups ?? []).filter((entry) => entry.team === teamId && entry.isStartingSeven).length;
  return [
    ['toss', Boolean(match?.tossWinner)],
    ['lineupA', startingSeven(match?.teamA?.id) === KABADDI_RULES.playersOnCourt],
    ['lineupB', startingSeven(match?.teamB?.id) === KABADDI_RULES.playersOnCourt],
  ];
}

// A half's length, which the rules keep in seconds, as the minutes shown.
export const minutesOf = (seconds) => Math.round((seconds ?? 0) / 60);
