// The live console's look, from the approved design (KhelScore Live Controller —
// Mobile, portrait). One fixed, high-contrast palette — the console is read in
// sunlight at the side of a mat, so it does not follow the app's dark theme —
// and every style built once, here: a chip picks one of a handful of prepared
// styles by its state, and nothing is assembled while the scorer taps.
import { StyleSheet } from 'react-native';

export const CONSOLE_COLORS = Object.freeze({
  ink: '#111111',
  paper: '#FFFFFF',
  raiding: '#C2500A',
  raidingText: '#8A3A00',
  defending: '#1B2A4A',
  clockCue: '#FFC9A0',
  danger: '#A31616',
  touch: '#17803D',
  touchText: '#0E5A2A',
  tackle: '#B91C1C',
  matStatus: '#EDEDED',
  raidSection: '#E3E3E3',
  touchSection: '#D8EFDF',
  tackleSection: '#F6D6D6',
  outFill: '#CFCBC2',
  outBorder: '#B5B0A5',
  outText: '#555555',
  idleBorder: '#777777',
  muted: '#444444',
  disabledFill: '#DDDDDD',
  disabledBorder: '#AAAAAA',
  ripple: 'rgba(0,0,0,0.18)',
  rippleOnDark: 'rgba(255,255,255,0.28)',
});

// The raid bar warms as the 30 seconds run down: plenty, ten left, five left.
export const RAID_BAR_TONES = Object.freeze(['#FFE3CF', '#FFE9A8', '#F6C9C9']);

// What a chip of each row turns into when it is picked.
const CHIP_FILLS = Object.freeze({
  raid: CONSOLE_COLORS.raiding,
  touch: CONSOLE_COLORS.touch,
  tackle: CONSOLE_COLORS.tackle,
});

// Every style names its border style, solid included: Android keeps a dashed
// border on a view whose new style merely leaves `borderStyle` out, so a
// player coming back in, or a bonus opening up, would stay dashed.
const chipBase = {
  borderStyle: 'solid',
  flex: 1,
  minWidth: 0,
  minHeight: 50,
  borderRadius: 6,
  borderWidth: 2,
  alignItems: 'center',
  justifyContent: 'center',
  paddingHorizontal: 2,
  overflow: 'hidden',
};

// chipStyles[row][state], state ∈ idle | on | out.
export const chipStyles = Object.fromEntries(
  Object.entries(CHIP_FILLS).map(([row, fill]) => [
    row,
    StyleSheet.create({
      idle: {
        ...chipBase,
        backgroundColor: CONSOLE_COLORS.paper,
        borderColor: CONSOLE_COLORS.idleBorder,
      },
      on: { ...chipBase, backgroundColor: fill, borderColor: CONSOLE_COLORS.ink },
      out: {
        ...chipBase,
        backgroundColor: CONSOLE_COLORS.outFill,
        borderColor: CONSOLE_COLORS.outBorder,
        borderStyle: 'dashed',
      },
    }),
  ]),
);

// A chip's two lines span its whole width and centre their text inside it,
// rather than each being as wide as its text. When the sides swap every chip
// shows another player, and a line that sized itself to its name would move on
// every chip at once — about forty layout updates on the phone's UI thread per
// raid, measured on a release build (2026-12-03). Spanning, the line's frame
// never changes; only its text does.
const chipLine = { alignSelf: 'stretch', textAlign: 'center' };
const numberText = { ...chipLine, fontSize: 24, lineHeight: 26, fontWeight: '800' };
const labelText = { ...chipLine, fontSize: 12, fontWeight: '600' };

export const chipText = StyleSheet.create({
  numberIdle: { ...numberText, color: CONSOLE_COLORS.ink },
  numberOn: { ...numberText, color: CONSOLE_COLORS.paper },
  numberOut: { ...numberText, color: CONSOLE_COLORS.outText },
  labelIdle: { ...labelText, color: CONSOLE_COLORS.ink },
  labelOn: { ...labelText, color: CONSOLE_COLORS.paper },
  labelOut: { ...labelText, color: CONSOLE_COLORS.outText },
});

export const CHIP_TEXT_BY_STATE = Object.freeze({
  idle: { number: chipText.numberIdle, label: chipText.labelIdle },
  on: { number: chipText.numberOn, label: chipText.labelOn },
  out: { number: chipText.numberOut, label: chipText.labelOut },
});

// The three rows: their band colour and the colour of their heading.
export const SECTION_TONES = Object.freeze({
  raid: { band: CONSOLE_COLORS.raidSection, heading: CONSOLE_COLORS.raidingText },
  touch: { band: CONSOLE_COLORS.touchSection, heading: CONSOLE_COLORS.touchText },
  tackle: { band: CONSOLE_COLORS.tackleSection, heading: CONSOLE_COLORS.danger },
});

export const RIPPLE = Object.freeze({ color: CONSOLE_COLORS.ripple, foreground: true });
export const RIPPLE_ON_DARK = Object.freeze({
  color: CONSOLE_COLORS.rippleOnDark,
  foreground: true,
});

// A layer over the whole console (the More sheet, the question before leaving).
// Spelled out: React Native 0.86 no longer has `StyleSheet.absoluteFillObject`.
export const FILL = Object.freeze({ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 });

// Text on the console never grows past this much of its designed size: the
// screen is laid out to the pixel, and a phone's largest font setting would push
// a row of chips off it.
export const MAX_FONT_SCALE = 1.15;
