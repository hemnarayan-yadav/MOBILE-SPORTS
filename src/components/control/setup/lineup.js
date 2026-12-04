// Adapted from frontend/src/pages/dashboard/manager/MatchSetup.jsx — the lineup
// rules of its setup form (`initialSide`, `initialSides`, `pickedIds`, `cycle`),
// lifted out of the page into a module so they are tested without a screen.
// The logic is the web's, unchanged.
import { KABADDI } from '../../../utils/constants.js';

export function initialSide(match, team) {
  const entries = match.lineups.filter((entry) => entry.team === team.id);
  if (entries.length) {
    return {
      starting: entries.filter((e) => e.isStartingSeven).map((e) => e.player.id),
      substitutes: entries.filter((e) => !e.isStartingSeven).map((e) => e.player.id),
      captainId: entries.find((e) => e.isMatchCaptain)?.player.id ?? '',
    };
  }
  // Default to the team's saved playing seven.
  return {
    starting: team.squad.filter((m) => m.isPlayingSeven).map((m) => m.player.id),
    substitutes: [],
    captainId: '',
  };
}

export const pickedIds = (side) => new Set([...side.starting, ...side.substitutes]);

// A player in both squads may be fielded by one side only (the backend refuses
// the rest, PLAYER_IN_BOTH_LINEUPS). Both sides can only start out claiming the
// same player when they default to their saved playing sevens; team A keeps
// them, and every later pick is blocked in the builder.
export function initialSides(match, teamA, teamB) {
  const sideA = initialSide(match, teamA);
  const takenByA = pickedIds(sideA);
  const sideB = initialSide(match, teamB);
  const free = (ids) => ids.filter((id) => !takenByA.has(id));
  const starting = free(sideB.starting);
  const substitutes = free(sideB.substitutes);
  const captainId = [...starting, ...substitutes].includes(sideB.captainId) ? sideB.captainId : '';
  return { A: sideA, B: { starting, substitutes, captainId } };
}

// Tapping a player cycles: not selected → starting seven → substitute → not selected.
export function cycle(side, playerId) {
  const { starting, substitutes } = side;
  if (starting.includes(playerId)) {
    const withoutStarter = starting.filter((id) => id !== playerId);
    return substitutes.length < KABADDI.maxSubstitutes
      ? { ...side, starting: withoutStarter, substitutes: [...substitutes, playerId] }
      : { ...side, starting: withoutStarter };
  }
  if (substitutes.includes(playerId)) {
    return {
      ...side,
      substitutes: substitutes.filter((id) => id !== playerId),
      captainId: side.captainId === playerId ? '' : side.captainId,
    };
  }
  if (starting.length < KABADDI.playersOnCourt)
    return { ...side, starting: [...starting, playerId] };
  if (substitutes.length < KABADDI.maxSubstitutes) {
    return { ...side, substitutes: [...substitutes, playerId] };
  }
  return side;
}

/** The body `PUT /admin/matches/:id/setup` takes. */
export const setupPayload = ({ tossWinner, tossDecision, sides }) => ({
  tossWinner,
  tossDecision,
  lineups: {
    teamA: {
      starting: sides.A.starting,
      substitutes: sides.A.substitutes,
      captainId: sides.A.captainId || null,
    },
    teamB: {
      starting: sides.B.starting,
      substitutes: sides.B.substitutes,
      captainId: sides.B.captainId || null,
    },
  },
});

/** The toss is in and both starting sevens are full. */
export const setupReady = ({ tossWinner, sides }) =>
  Boolean(tossWinner) &&
  sides.A.starting.length === KABADDI.playersOnCourt &&
  sides.B.starting.length === KABADDI.playersOnCourt;
