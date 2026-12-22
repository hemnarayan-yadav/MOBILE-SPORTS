import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { fontFamily } from '../../theme/fonts.js';
import { useTheme } from '../../theme/useTheme.js';

const VARIANTS = Object.freeze({
  body: { fontSize: 15, lineHeight: 21, weight: 'regular' },
  small: { fontSize: 12, lineHeight: 17, weight: 'regular' },
  label: { fontSize: 12, lineHeight: 17, weight: 'semibold' },
  title: { fontSize: 20, lineHeight: 26, hindiLineHeight: 29, weight: 'bold' },
  // Barlow Condensed, for scores and clocks.
  score: { fontSize: 26, lineHeight: 28, weight: 'bold', display: true },
  bigScore: { fontSize: 52, lineHeight: 56, weight: 'bold', display: true },
  heading: { fontSize: 30, lineHeight: 38, hindiLineHeight: 44, weight: 'bold', display: true },
  clock: { fontSize: 14, lineHeight: 18, weight: 'bold', display: true },
});

// The furthest the phone's own text-size setting may enlarge the app's text.
// Many phones here are set to a large font or display size, and at full scale
// names and numbers ran into each other on fixed-width rows. 1.3× still serves
// somebody who needs larger text (owner, 2026-12-22); a caller may pass its
// own `maxFontSizeMultiplier`.
export const MAX_FONT_SCALE = 1.3;

const isPlainText = (child) => typeof child === 'string' || typeof child === 'number';

// Android measures bold Devanagari a hair narrower than it draws it, so text
// sized to itself wraps and its last word is lost. A closing space is measured
// and never drawn, which is the room the last word needs.
function withRoom(children) {
  const parts = [children].flat();
  return parts.length > 0 && parts.every(isPlainText) ? [...parts, ' '].join('') : children;
}

// Themed text in the app's type scale. Hindi text is set in Noto Sans
// Devanagari (see theme/fonts.js); `tone` picks a token colour; `display` sets
// any variant in Barlow Condensed (names, numbers).
export default function AppText({
  variant = 'body',
  tone = 'text',
  weight,
  display: displayFace,
  style,
  children,
  ...props
}) {
  const { i18n } = useTranslation();
  const { colors } = useTheme();
  const {
    fontSize,
    lineHeight,
    // Devanagari stands taller than the Latin it shares a size with.
    hindiLineHeight = lineHeight,
    display: variantDisplay,
    ...base
  } = VARIANTS[variant] ?? VARIANTS.body;
  const hindi = i18n.language === 'hi';
  const display = displayFace ?? variantDisplay;
  const family = fontFamily({ language: i18n.language, weight: weight ?? base.weight, display });
  return (
    <Text
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...props}
      style={[
        { fontFamily: family, fontSize, lineHeight: hindi ? hindiLineHeight : lineHeight, color: colors[tone] ?? colors.text },
        display && { fontVariant: ['tabular-nums'] },
        style,
      ]}
    >
      {hindi ? withRoom(children) : children}
    </Text>
  );
}
