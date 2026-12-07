// Everything kabaddi-specific the viewer shows: commentary from the raid log,
// the live court panel, and which team and player statistics mean something.
// Shared screens reach it only through getSportUI(match.sport) (../index.js),
// so another sport (Cricket) plugs in as its own folder.
import LivePanel from './LivePanel.jsx';
import {
  buildTimeline,
  describeEvent,
  describeRaid,
  matchDirectory,
  matchScorers,
  raidPointsBySide,
  raidSequence,
  sidePlayers,
} from './commentary.js';

// Rows of the head-to-head team statistics (keys of `live.teamStats` and of
// the `stats.*` translations).
const TEAM_STAT_ROWS = Object.freeze([
  'totalPoints',
  'raidPoints',
  'tacklePoints',
  'allOutPoints',
  'technicalPoints',
  'extraPoints',
  'superRaids',
  'superTackles',
]);

export const kabaddiUI = Object.freeze({
  LivePanel,
  buildTimeline,
  describeEvent,
  describeRaid,
  matchDirectory,
  matchScorers,
  raidPointsBySide,
  raidSequence,
  sidePlayers,
  teamStatRows: TEAM_STAT_ROWS,
});
