// The board's settings menu, opened from the operator's ••• button, after the
// owner's "menu only" design: the board's settings in a card along the foot of
// the board. The announcer's calls are not in it — they stay on the board
// itself (BoardVoices.jsx).
//
// It is a card drawn over the board rather than the app's sheet or a modal: no
// header, nothing dimmed and no slide, so it opens at once and the board stays
// readable behind it — and it stops short of the calls' row (`keepClear`, the
// height left free at the foot), so the calls can still be seen and tapped
// while it is open. A tap elsewhere, or the system back gesture (handled by the
// board), closes it.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { stopVoice } from '../../lib/boardSounds.js';
import { useBoardStore } from '../../store/boardStore.js';
import { fontFamily } from '../../theme/fonts.js';
import {
  DEFAULT_HALF_MINUTES,
  MAX_HALF_MINUTES,
  MIN_HALF_MINUTES,
} from '../../utils/boardClock.js';
import { BOARD_THEME_LIST } from './boardTheme.js';

// What one tap of the clock's +/- is worth. A minute was too coarse for a half
// that is ten; thirty seconds can be tapped twice to make the same minute.
const CLOCK_STEP_SECONDS = 30;
const CONTROL = 44;
const THEME_ICON = Object.freeze({ light: 'sunny-outline', night: 'moon-outline' });

export default function BoardMenu({
  open,
  onClose,
  palette,
  inPlay,
  phaseAction,
  onNewMatch,
  keepClear = 0,
}) {
  const { t, i18n } = useTranslation();
  const theme = useBoardStore((s) => s.theme);
  const sound = useBoardStore((s) => s.sound);
  const halfSeconds = useBoardStore((s) => s.halfSeconds);
  const setTheme = useBoardStore((s) => s.setTheme);
  const setSound = useBoardStore((s) => s.setSound);
  const setHalfMinutes = useBoardStore((s) => s.setHalfMinutes);
  const shiftMatchClock = useBoardStore((s) => s.shiftMatchClock);

  const language = i18n.language?.startsWith('hi') ? 'hi' : 'en';
  const fonts = {
    title:
      language === 'hi' ? fontFamily({ language, weight: 'bold' }) : fontFamily({ display: true }),
    regular: fontFamily({ language }),
    semibold: fontFamily({ language, weight: 'semibold' }),
  };

  if (!open) return null;

  const toggleSound = () => {
    if (sound) stopVoice();
    setSound(!sound);
  };

  return (
    <View style={[styles.root, { bottom: keepClear }]}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t('common.close')}
        testID="board-menu-scrim"
      />
      <View style={styles.foot} pointerEvents="box-none">
        <View
          accessibilityViewIsModal
          accessibilityLabel={t('app.board.settings')}
          style={[styles.card, { backgroundColor: palette.panel, borderColor: palette.line }]}
        >
          <View style={styles.settings}>
            <Text
              style={[styles.title, { color: palette.text, fontFamily: fonts.title }]}
              accessibilityRole="header"
            >
              {t('app.board.settings')}
            </Text>
            <View
              accessibilityLabel={t('app.board.theme')}
              style={[styles.themes, { backgroundColor: palette.page, borderColor: palette.line }]}
            >
              {BOARD_THEME_LIST.map((name) => (
                <MenuIcon
                  key={name}
                  icon={THEME_ICON[name]}
                  label={t(`app.board.themeName.${name}`)}
                  active={theme === name}
                  palette={palette}
                  onPress={() => setTheme(name)}
                  segment
                />
              ))}
            </View>
            <MenuIcon
              icon={sound ? 'volume-high-outline' : 'volume-mute-outline'}
              label={t(sound ? 'app.board.soundOn' : 'app.board.soundOff')}
              active={sound}
              accent
              palette={palette}
              onPress={toggleSound}
            />
            {/* Thirty seconds a tap, as often as the half needs — the store
                  puts no limit on how many times, and a tap that would take the
                  clock past the end of the half is clamped rather than refused. */}
            <MenuIcon
              icon="add-circle-outline"
              label={t('app.board.addSeconds')}
              disabled={!inPlay}
              palette={palette}
              onPress={() => shiftMatchClock(CLOCK_STEP_SECONDS)}
            />
            <MenuIcon
              icon="remove-circle-outline"
              label={t('app.board.cutSeconds')}
              disabled={!inPlay}
              palette={palette}
              onPress={() => shiftMatchClock(-CLOCK_STEP_SECONDS)}
            />
            <View style={[styles.divider, { backgroundColor: palette.line }]} />
            <HalfField
              label={t('app.board.firstHalfMinutes')}
              seconds={halfSeconds[1]}
              palette={palette}
              fonts={fonts}
              onChange={(minutes) => setHalfMinutes(1, minutes)}
            />
            <HalfField
              label={t('app.board.secondHalfMinutes')}
              seconds={halfSeconds[2]}
              palette={palette}
              fonts={fonts}
              onChange={(minutes) => setHalfMinutes(2, minutes)}
            />
            <View style={styles.spacer} />
            <MenuButton palette={palette} font={fonts.semibold} onPress={onNewMatch}>
              {t('app.board.newMatch')}
            </MenuButton>
            {phaseAction ? (
              <MenuButton
                palette={palette}
                font={fonts.semibold}
                primary
                onPress={phaseAction.onPress}
                testID="board-phase-action"
              >
                {phaseAction.label}
              </MenuButton>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

// A setting said in a glyph; its name is the accessibility label. `segment` is
// a half of the look switch, `accent` lights in the accent colour.
function MenuIcon({ icon, label, active, disabled, accent, segment, palette, onPress }) {
  const on = Boolean(active);
  const litBg = accent ? palette.accent : palette.text;
  const litFg = accent ? palette.onAccent : palette.panel;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        segment ? styles.segment : styles.icon,
        !segment && { borderColor: on ? litBg : palette.line },
        { backgroundColor: on ? litBg : segment ? 'transparent' : palette.panel },
        { opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
      ]}
    >
      <Ionicons name={icon} size={20} color={on ? litFg : palette.text} />
    </Pressable>
  );
}

function MenuButton({ palette, font, primary, onPress, testID, children }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: palette.accent, borderColor: palette.accent, paddingHorizontal: 28 }
          : { backgroundColor: palette.panel, borderColor: palette.line },
        { opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          { color: primary ? palette.onAccent : palette.text, fontFamily: font },
        ]}
      >
        {children}
      </Text>
    </Pressable>
  );
}

// A half's length in minutes, taken when the field is left.
function HalfField({ label, seconds, palette, fonts, onChange }) {
  const [text, setText] = useState(String(Math.round(seconds / 60)));
  useEffect(() => setText(String(Math.round(seconds / 60))), [seconds]);
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: palette.muted, fontFamily: fonts.regular }]}>
        {label}
      </Text>
      <TextInput
        value={text}
        onChangeText={(value) => setText(value.replace(/\D/g, ''))}
        onBlur={() => onChange(text === '' ? DEFAULT_HALF_MINUTES : Number(text))}
        keyboardType="number-pad"
        maxLength={2}
        accessibilityLabel={label}
        accessibilityHint={`${MIN_HALF_MINUTES}–${MAX_HALF_MINUTES}`}
        style={[
          styles.input,
          {
            borderColor: palette.line,
            backgroundColor: palette.page,
            color: palette.text,
            fontFamily: fonts.regular,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, left: 0, right: 0, justifyContent: 'flex-end' },
  foot: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 6 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
    gap: 8,
    shadowColor: '#050814',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  settings: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 12,
    rowGap: 8,
  },
  title: { fontSize: 26, marginRight: 8 },
  themes: {
    flexDirection: 'row',
    gap: 2,
    padding: 3,
    height: CONTROL,
    borderRadius: 14,
    borderWidth: 1,
  },
  segment: {
    width: CONTROL,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    width: CONTROL,
    height: CONTROL,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: { width: 1, height: 28, marginHorizontal: 6 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fieldLabel: { fontSize: 15 },
  input: {
    width: 72,
    height: CONTROL,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  spacer: { flexGrow: 1 },
  button: {
    height: CONTROL,
    paddingHorizontal: 24,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 16 },
});
