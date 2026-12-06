// The scoreboard's sounds: three cues and the announcer's calls.
//
// The same takes the website's big display uses
// (frontend/public/audio → assets/audio here), so a ground hears the same
// siren whether the board is a laptop on the scorer's table or a phone on a
// monitor. Nothing is fetched: they are bundled with the app and play offline
// like the rest of the board.
//
//   siren     — tapped, end of a half or a called stoppage
//   do-or-die — tapped, the raid that has to produce
//   countdown — automatic, the last ten seconds of a raid (10 → 1)
//   voices    — the announcer's calls, tapped from the settings menu's tiles
//               (assets/audio/voices), one at a time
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
import oneMinute from '../../assets/audio/voices/1m.mp3';
import secondHalfStart from '../../assets/audio/voices/2nd-half-start.mp3';
import threeMinutes from '../../assets/audio/voices/3m.mp3';
import allOut from '../../assets/audio/voices/all-out.mp3';
import halfTime from '../../assets/audio/voices/half-time.mp3';
import injuryTimeout from '../../assets/audio/voices/injury-timeout.mp3';
import lastPlayer from '../../assets/audio/voices/last-player.mp3';
import lastRaid from '../../assets/audio/voices/last-raid.mp3';
import lastRaidOfHalf from '../../assets/audio/voices/last-raid-of-half.mp3';
import matchEnd from '../../assets/audio/voices/match-end.mp3';
import reviewSuccess from '../../assets/audio/voices/review-success.mp3';
import reviewUnsuccess from '../../assets/audio/voices/review-unsuccess.mp3';
import scoresLevel from '../../assets/audio/voices/scores-level.mp3';
import substitution from '../../assets/audio/voices/substitution.mp3';
import superRaid from '../../assets/audio/voices/super-raid.mp3';
import superTackle from '../../assets/audio/voices/super-tackle.mp3';
import timeoutEnd from '../../assets/audio/voices/timeout-end.mp3';
import timeoutStart from '../../assets/audio/voices/timeout-start.mp3';
import tossDone from '../../assets/audio/voices/toss-done.mp3';

// The announcer's calls, in the order the menu draws its tiles; each key is
// also its tile's name (`app.board.voice.<key>`).
const VOICE_TAKES = Object.freeze({
  oneMinute,
  secondHalfStart,
  threeMinutes,
  allOut,
  halfTime,
  injuryTimeout,
  lastPlayer,
  lastRaid,
  lastRaidOfHalf,
  matchEnd,
  reviewSuccess,
  reviewUnsuccess,
  scoresLevel,
  substitution,
  superRaid,
  superTackle,
  timeoutEnd,
  timeoutStart,
  tossDone,
});

export const BOARD_VOICES = Object.freeze(Object.keys(VOICE_TAKES));

const SOURCES = Object.freeze({
  siren: sirenTake,
  doOrDie: doOrDieTake,
  countdown: countdownTake,
  ...VOICE_TAKES,
});

// The raid clock reading at which the countdown take begins. The take itself
// is ten seconds long and counts 10 down to 1, so it starts as the clock
// crosses ten and finishes at the whistle.
export const COUNTDOWN_AT_SECONDS = 10;

let audioModule;
let unavailable = false;
const players = new Map();

// The call being played, if any. The menu's tiles read it through
// `subscribeVoice`, so only they redraw when it changes — never the board.
let currentVoice = null;
const voiceListeners = new Set();

function setCurrentVoice(key) {
  if (currentVoice === key) return;
  currentVoice = key;
  for (const listener of voiceListeners) listener();
}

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

async function playerFor(name) {
  if (players.has(name)) return players.get(name);
  const audio = await loadAudio();
  if (!audio) return null;
  try {
    const player = audio.createAudioPlayer(SOURCES[name]);
    if (VOICE_TAKES[name]) {
      player.addListener('playbackStatusUpdate', (status) => {
        if (status.didJustFinish && currentVoice === name) setCurrentVoice(null);
      });
    }
    players.set(name, player);
    return player;
  } catch {
    return null;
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
  try {
    const player = players.get('countdown');
    if (!player) return;
    player.pause();
    player.seekTo(0);
  } catch {
    /* nothing playing */
  }
}

/** Creates every player now, so no tap waits for a load. Never throws. */
export async function preloadBoardSounds() {
  for (const name of Object.keys(SOURCES)) {
    if (unavailable) return;
    await playerFor(name);
  }
}

/** The call being played, or null. */
export const playingVoice = () => currentVoice;

/** Calls `listener` whenever a call starts or stops; returns the unsubscribe. */
export function subscribeVoice(listener) {
  voiceListeners.add(listener);
  return () => voiceListeners.delete(listener);
}

/** Stops the call being played, if any. */
export function stopVoice() {
  const player = currentVoice && players.get(currentVoice);
  setCurrentVoice(null);
  if (!player) return;
  try {
    player.pause();
    player.seekTo(0);
  } catch {
    /* nothing playing */
  }
}

/**
 * A tile's tap: plays the call from its beginning, cutting any other — or, when
 * it is the call already playing, stops it. Never throws.
 */
export async function toggleVoice(key) {
  const again = currentVoice === key;
  stopVoice();
  if (again) return;
  setCurrentVoice(key);
  const player = await playerFor(key);
  // Another tap may have cut this call while its player was being made.
  if (currentVoice !== key) return;
  try {
    if (!player) throw new Error('no player');
    player.seekTo(0);
    player.play();
  } catch {
    setCurrentVoice(null);
  }
}

/** Frees the players when the board is closed. */
export function releaseBoardSounds() {
  setCurrentVoice(null);
  for (const player of players.values()) {
    try {
      player.remove();
    } catch {
      /* already gone */
    }
  }
  players.clear();
}
