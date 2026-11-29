// Ported from frontend/src/utils/accentPalette.js — the same shades, handed to
// React Native as colour strings instead of CSS variables (`accentColors` below
// replaces the web's `accentStyle`). Keep the maths identical: `npm run drift`
// flags any change to the web file.
//
// Design v2: one accent colour (`#rrggbb` — a player's photo colour, a team's
// or tournament's logo colour) turned into the shades a screen is drawn with:
// base (the colour, its lightness kept to a range that shows on light and dark
// cards), strong (carries white text, 4.5:1 or better), light and pale (the
// photo ring's soft stops; light is also the text shade on a dark card).

const HEX = /^#[0-9a-f]{6}$/i;

// Used when the owner of the page has no colour of their own.
export const DEFAULT_ACCENT = '#2563eb';

const BASE_LIGHTNESS = Object.freeze({ min: 0.38, max: 0.6 });
const STRONG_START_LIGHTNESS = 0.45;
const STRONG_MIN_LIGHTNESS = 0.1;
const STRONG_STEP = 0.03;
const LIGHT_LIGHTNESS = 0.68;
const PALE_LIGHTNESS = 0.88;
const TEXT_CONTRAST = 4.5;
const WHITE = [255, 255, 255];

export const isAccent = (value) => HEX.test(value ?? '');

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl([r, g, b]) {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h / 6, s, l };
}

function hueToChannel(p, q, t) {
  let x = t;
  if (x < 0) x += 1;
  if (x > 1) x -= 1;
  if (x < 1 / 6) return p + (q - p) * 6 * x;
  if (x < 1 / 2) return q;
  if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
  return p;
}

function hslToRgb({ h, s, l }) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [h + 1 / 3, h, h - 1 / 3].map((t) => Math.round(hueToChannel(p, q, t) * 255));
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const clamp = (value, { min, max }) => Math.min(max, Math.max(min, value));

/** The four shades of an accent colour as `[r, g, b]`; any invalid value falls back to the default. */
export function accentPalette(value) {
  const hsl = rgbToHsl(hexToRgb(isAccent(value) ? value : DEFAULT_ACCENT));
  const base = hslToRgb({ ...hsl, l: clamp(hsl.l, BASE_LIGHTNESS) });

  let strongLightness = Math.min(hsl.l, STRONG_START_LIGHTNESS);
  let strong = hslToRgb({ ...hsl, l: strongLightness });
  while (contrastRatio(strong, WHITE) < TEXT_CONTRAST && strongLightness > STRONG_MIN_LIGHTNESS) {
    strongLightness -= STRONG_STEP;
    strong = hslToRgb({ ...hsl, l: strongLightness });
  }

  return {
    base,
    strong,
    light: hslToRgb({ ...hsl, l: LIGHT_LIGHTNESS }),
    pale: hslToRgb({ ...hsl, l: PALE_LIGHTNESS }),
  };
}

const rgb = ([r, g, b], alpha = 1) =>
  alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;

/**
 * The shades as colour strings for a screen in `scheme` ('light' | 'dark'):
 * `text` is the accent written on a card, and `alpha(shade, a)` any shade at
 * an opacity.
 */
export function accentColors(value, scheme = 'light') {
  const palette = accentPalette(value);
  return {
    base: rgb(palette.base),
    strong: rgb(palette.strong),
    light: rgb(palette.light),
    pale: rgb(palette.pale),
    text: rgb(scheme === 'dark' ? palette.light : palette.strong),
    alpha: (shade, a) => rgb(palette[shade], a),
  };
}
