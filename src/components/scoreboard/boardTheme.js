// The scoreboard's two looks, and the sizes it is drawn at.
//
// The board does not follow the app's theme on purpose. The phone may be set
// to dark while the match is played at two in the afternoon, and this screen is
// made to be mirrored onto a monitor at a ground — so the board carries its own
// choice, and **Clean is the default**, because a dark board in sunlight is
// unreadable on a phone and washed out on a screen beside a window.
//
//   clean — white cards on a cool grey page. The daylight board, and the
//           colours of the owner's `A · Clean Light` design.
//   night — the same board in ink: no gradients, nothing to glare.
export const BOARD_THEMES = Object.freeze({
  CLEAN: 'light',
  NIGHT: 'night',
});

export const BOARD_THEME_LIST = Object.freeze(Object.values(BOARD_THEMES));

const CLEAN = Object.freeze({
  key: BOARD_THEMES.CLEAN,
  page: '#F3F5F9',
  panel: '#FFFFFF',
  line: '#E2E8F0',
  text: '#0B1020',
  muted: '#475569',
  faint: '#94A3B8',
  pill: '#E4E9F2',
  pillText: '#334155',
  teamA: '#C2410C',
  teamB: '#1E40AF',
  // The raid number, by how much is left: green, then amber, then red.
  raidIdle: '#334155',
  raidOk: '#16A34A',
  raidWarn: '#F59E0B',
  raidUrgent: '#DC2626',
  ringTrack: '#E2E8F0',
  dodBorder: '#FCA5A5',
  dodText: '#B91C1C',
  dodOn: '#DC2626',
  dodOnText: '#FFFFFF',
  sirenBorder: '#FCD34D',
  sirenText: '#B45309',
  sirenOn: '#F59E0B',
  sirenOnText: '#0B1020',
  control: '#CBD5E1',
  controlText: '#475569',
  accent: '#C2410C',
  onAccent: '#FFFFFF',
});

const NIGHT = Object.freeze({
  key: BOARD_THEMES.NIGHT,
  page: '#060A13',
  panel: '#111A2E',
  line: '#24324F',
  text: '#F6F3EE',
  muted: '#9AA3B8',
  faint: '#64748B',
  pill: '#111A2E',
  pillText: '#9AA3B8',
  teamA: '#F98037',
  teamB: '#60A5FA',
  raidIdle: '#9AA3B8',
  raidOk: '#4ADE80',
  raidWarn: '#FBBF24',
  raidUrgent: '#F87171',
  ringTrack: '#24324F',
  dodBorder: '#7F1D1D',
  dodText: '#F87171',
  dodOn: '#DC2626',
  dodOnText: '#FFFFFF',
  sirenBorder: '#78350F',
  sirenText: '#FBBF24',
  sirenOn: '#F59E0B',
  sirenOnText: '#0B1020',
  control: '#24324F',
  controlText: '#9AA3B8',
  accent: '#F98037',
  onAccent: '#11141E',
});

const PALETTES = Object.freeze({
  [BOARD_THEMES.CLEAN]: CLEAN,
  [BOARD_THEMES.NIGHT]: NIGHT,
});

export const boardPalette = (theme) => PALETTES[theme] ?? CLEAN;

/** The raid number's colour for what is left of its thirty seconds. */
export function raidTone(palette, remaining, running) {
  if (!running && remaining >= 30) return palette.raidIdle;
  if (remaining > 20) return palette.raidOk;
  if (remaining > 10) return palette.raidWarn;
  return palette.raidUrgent;
}

// The smallest type the board ever asks for. Android refuses a text size that
// is not positive — with letter spacing set it throws ("FontSize should be a
// positive value") and the app closes — and a size worked out from a measured
// box can reach zero or below: a team card measured in the portrait frame drawn
// before the landscape lock lands is narrower than its name needs. Every size
// the board computes passes through `typeSize`, so none can go under this.
export const MIN_TYPE = 8;

/** A computed text size, never below MIN_TYPE and never NaN. */
export const typeSize = (size) => (Number.isFinite(size) ? Math.max(MIN_TYPE, size) : MIN_TYPE);

// Televisions crop the edge of what they are sent — older sets by as much as
// five percent — so nothing the board draws goes nearer the edge than this.
export const OVERSCAN = 0.05;

/**
 * Every size is a fraction of the screen's shorter side, so the same board
 * reads on a phone in the hand and on a monitor it is mirrored to. Worked out
 * once per screen size, never per frame.
 *
 * The middle column carries the lot — wordmark, half, clock, ring, cues — so
 * these fractions are chosen to **sum under the height available**. Added up
 * with the four gaps between them they come to about 0.85 of the shorter side,
 * against the 0.95 the gutters now leave. Making any of them larger means
 * taking it from another, or a small phone clips.
 *
 * **The top and bottom gutters are half the sides'.** The 5% an old television
 * crops is worth keeping at the edges a mirrored picture loses, but on a phone
 * held in the hand it was simply a band of empty page above the cards. Halving
 * it vertically is where the extra room for the score and the wordmark came
 * from.
 */
// Below this width-to-height ratio the score's buttons sit under it rather than
// beside it (owner, 2026-12-08). A phone, and a 16:9 or 16:10 tablet, keep them
// beside it; a 4:3 tablet's narrow cards put them under.
const STEPS_BELOW_ASPECT = 1.4;

export function boardScale({ width, height }) {
  const short = Math.min(width, height);
  const ring = Math.round(short * 0.38);
  return {
    // On a squarer screen the cards are narrow, and the + and − beside the score
    // would take two fifths of one; there they go under it.
    stepsBelow: width / height < STEPS_BELOW_ASPECT,
    gutter: Math.round(short * OVERSCAN),
    gutterV: Math.round(short * OVERSCAN * 0.5),
    logo: Math.round(short * 0.095),
    pill: typeSize(Math.round(short * 0.055)),
    clock: typeSize(Math.round(short * 0.18)),
    ring,
    // Sized from the ring rather than the screen, so the number always sits
    // inside its own circle whatever the screen is.
    raidNumber: typeSize(Math.round(ring * 0.52)),
    raidLabel: typeSize(Math.round(short * 0.026)),
    teamName: typeSize(Math.round(short * 0.082)),
    // The biggest thing on the board by a distance, because it is the one
    // thing being read from the far side of a ground. The card lays itself
    // out name on top and the score below it, flanked by its + and −, so the
    // score takes all the height the name leaves.
    score: typeSize(Math.round(short * 0.56)),
    label: typeSize(Math.round(short * 0.026)),
    // A tap target never shrinks below what a thumb needs.
    control: Math.max(40, Math.round(short * 0.085)),
    step: Math.max(36, Math.round(short * 0.072)),
    // The entry-song button beside each team's name.
    entry: Math.max(32, Math.round(short * 0.05)),
  };
}
