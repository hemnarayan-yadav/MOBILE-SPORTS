// The scoreboard's sounds: three cues, the announcer's six calls and the two
// entry songs.
//
// The cues are the takes the website's big display uses (frontend/public/audio
// → assets/audio here), so a ground hears the same siren whether the board is
// a laptop on the scorer's table or a phone on a monitor. Nothing is fetched:
// every take is bundled with the app and plays offline like the rest of the
// board.
//
//   siren     — tapped, end of a half or a called stoppage
//   do-or-die — tapped, the raid that has to produce
//   countdown — automatic, the last ten seconds of a raid (10 → 1)
//   calls     — the announcer's six calls (assets/audio/voices), made by the
//               board itself at the moments of the match they name
//               (lib/boardCalls.js), one at a time
//   entry     — each team's entry song (assets/audio/entry), played from its
//               card; a call spoken over it lowers it
//
// `expo-audio` is native, so it is loaded on demand inside a `try`, for the
// reason set out in lib/boardNative.js: a build made before it was added must
// still show a working board, silently, rather than failing to open.
//
// Players are created once and kept, because creating one costs a file read
// and the siren is tapped in the middle of a match. `preloadBoardSounds`
// creates them all when the board has opened, so the first tap of each plays
// at once rather than after a load.

import countdownTake from '../../assets/audio/kabaddi_10_second_raid.mp3';
import doOrDieTake from '../../assets/audio/do_or_die.mp3';
import sirenTake from '../../assets/audio/kabaddi_siren.mp3';
import entryOne from '../../assets/audio/entry/entry-1.mp3';
import entryTwo from '../../assets/audio/entry/entry-2.mp3';
import oneMinute from '../../assets/audio/voices/1m.mp3';
import secondHalfStart from '../../assets/audio/voices/2nd-half-start.mp3';
import fiveMinutes from '../../assets/audio/voices/5m.mp3';
import threeMinutes from '../../assets/audio/voices/3m.mp3';
import halfTime from '../../assets/audio/voices/half-time.mp3';
import matchEnd from '../../assets/audio/voices/match-end.mp3';

export const BOARD_CALLS = Object.freeze({
  SECOND_HALF_START: 'secondHalfStart',
  FIVE_MINUTES: 'fiveMinutes',
  THREE_MINUTES: 'threeMinutes',
  ONE_MINUTE: 'oneMinute',
  HALF_TIME: 'halfTime',
  MATCH_END: 'matchEnd',
});

const CALL_TAKES = Object.freeze({
  [BOARD_CALLS.SECOND_HALF_START]: secondHalfStart,
  [BOARD_CALLS.FIVE_MINUTES]: fiveMinutes,
  [BOARD_CALLS.THREE_MINUTES]: threeMinutes,
  [BOARD_CALLS.ONE_MINUTE]: oneMinute,
  [BOARD_CALLS.HALF_TIME]: halfTime,
  [BOARD_CALLS.MATCH_END]: matchEnd,
});

// One entry song a team.
const ENTRY_TAKES = Object.freeze({ A: entryOne, B: entryTwo });
const entryTake = (side) => `entry${side}`;
const ENTRY_SIDES = Object.freeze(
  Object.fromEntries(Object.keys(ENTRY_TAKES).map((side) => [entryTake(side), side])),
);

const SOURCES = Object.freeze({
  siren: sirenTake,
  doOrDie: doOrDieTake,
  countdown: countdownTake,
  ...CALL_TAKES,
  ...Object.fromEntries(Object.entries(ENTRY_TAKES).map(([side, take]) => [entryTake(side), take])),
});

// The raid clock reading at which the countdown take begins. The take itself
// is ten seconds long and counts 10 down to 1, so it starts as the clock
// crosses ten and finishes at the whistle.
export const COUNTDOWN_AT_SECONDS = 10;

// How loud an entry song stays while a call is spoken over it.
const DUCKED_VOLUME = 0.3;

let audioModule;
let unavailable = false;
const players = new Map();

// One call at a time (a new one cuts the last), and one entry song.
let currentCall = null;
let currentEntry = null;
let onEntryEnded = null;

async function loadAudio() {
  if (unavailable) return null;
  if (!audioModule) {
    try {
      audioModule = await import('expo-audio');
    } catch {
      unavailable = true;
      return null;
    }
  }
  return audioModule;
}

function setEntryVolume(volume) {
  const player = currentEntry && players.get(entryTake(currentEntry));
  if (!player) return;
  try {
    player.volume = volume;
  } catch {
    /* gone */
  }
}

function endCall(key) {
  if (currentCall !== key) return;
  currentCall = null;
  setEntryVolume(1);
}

function endEntry(side) {
  if (currentEntry !== side) return;
  const done = onEntryEnded;
  currentEntry = null;
  onEntryEnded = null;
  done?.();
}

async function playerFor(name) {
  if (players.has(name)) return players.get(name);
  const audio = await loadAudio();
  if (!audio) return null;
  try {
    const player = audio.createAudioPlayer(SOURCES[name]);
    if (CALL_TAKES[name] || ENTRY_SIDES[name]) {
      player.addListener('playbackStatusUpdate', (status) => {
        if (!status.didJustFinish) return;
        if (CALL_TAKES[name]) endCall(name);
        else endEntry(ENTRY_SIDES[name]);
      });
    }
    players.set(name, player);
    return player;
  } catch {
    return null;
  }
}

function halt(player) {
  if (!player) return;
  try {
    player.pause();
    player.seekTo(0);
  } catch {
    /* nothing playing */
  }
}

/**
 * Plays one of the takes from its beginning, replacing itself if it is
 * already playing — tapping the siren twice means two sirens, not one ignored.
 *
 * Resolves false when this build cannot play audio or the take failed; never
 * throws, because a sound that does not come out is not worth interrupting a
 * match over.
 */
export async function playBoardSound(name) {
  try {
    const player = await playerFor(name);
    if (!player) return false;
    player.seekTo(0);
    player.play();
    return true;
  } catch {
    return false;
  }
}

/** Stops the countdown, for a raid that ended before the whistle. */
export async function stopCountdown() {
  halt(players.get('countdown'));
}

/** Creates every player now, so no tap waits for a load. Never throws. */
export async function preloadBoardSounds() {
  for (const name of Object.keys(SOURCES)) {
    if (unavailable) return;
    await playerFor(name);
  }
}

/** Stops the call being spoken, if any. */
export function stopCall() {
  const player = currentCall && players.get(currentCall);
  endCall(currentCall);
  halt(player);
}

/**
 * Speaks one of the announcer's calls from its beginning, cutting any other and
 * lowering an entry song under it. Never throws.
 */
export async function playCall(key) {
  stopCall();
  currentCall = key;
  setEntryVolume(DUCKED_VOLUME);
  const player = await playerFor(key);
  // Another call may have cut this one while its player was being made.
  if (currentCall !== key) return;
  try {
    if (!player) throw new Error('no player');
    player.seekTo(0);
    player.play();
  } catch {
    endCall(key);
  }
}

/** Stops the entry song, if one is playing, without calling its `onEnded`. */
export function stopEntry() {
  const player = currentEntry && players.get(entryTake(currentEntry));
  currentEntry = null;
  onEntryEnded = null;
  halt(player);
  try {
    if (player) player.volume = 1;
  } catch {
    /* gone */
  }
}

/**
 * Plays a team's entry song from its beginning, stopping the other team's;
 * `onEnded` is called if it runs to its end. Never throws: a song this build
 * cannot play leaves the team's screen up, silent.
 */
export async function playEntry(side, onEnded) {
  stopEntry();
  currentEntry = side;
  onEntryEnded = onEnded ?? null;
  const player = await playerFor(entryTake(side));
  if (currentEntry !== side || !player) return;
  try {
    player.volume = currentCall ? DUCKED_VOLUME : 1;
    player.seekTo(0);
    player.play();
  } catch {
    /* silent */
  }
}

/** Frees the players when the board is closed. */
export function releaseBoardSounds() {
  currentCall = null;
  currentEntry = null;
  onEntryEnded = null;
  for (const player of players.values()) {
    try {
      player.remove();
    } catch {
      /* already gone */
    }
  }
  players.clear();
}
