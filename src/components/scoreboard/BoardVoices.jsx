// The announcer's calls, always on the board: one row of small, same-width
// tiles along its foot, scrolling sideways where the screen is too narrow for
// all of them. A tap plays the call from its beginning and cuts any other; a
// tap on the call that is playing stops it. While the board's sound is off the
// row fades and does not answer.
//
// Speed: every take is loaded when the board opens (lib/boardSounds.js), and
// which call is playing lives in the sound module, read here alone — a tap
// redraws this row, never the board.
import { memo, useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BOARD_VOICES, playingVoice, subscribeVoice, toggleVoice } from '../../lib/boardSounds.js';
import { fontFamily } from '../../theme/fonts.js';

// A tile is never drawn narrower than this; past it the row scrolls sideways.
const TILE_MIN_WIDTH = 70;
// The row's height, which the board leaves free for it.
export const VOICE_ROW_HEIGHT = 44;
// The tiles' fade while the board is silent.
const MUTED_OPACITY = 0.45;

const BoardVoices = memo(function BoardVoices({ palette, muted }) {
  const { t, i18n } = useTranslation();
  const playing = useSyncExternalStore(subscribeVoice, playingVoice);
  const font = fontFamily({
    language: i18n.language?.startsWith('hi') ? 'hi' : 'en',
    weight: 'semibold',
  });
  return (
    <ScrollView
      horizontal
      keyboardShouldPersistTaps="handled"
      accessibilityLabel={t('app.board.voices')}
      style={{ opacity: muted ? MUTED_OPACITY : 1 }}
      contentContainerStyle={styles.voices}
    >
      {BOARD_VOICES.map((key, index) => {
        const on = key === playing;
        const name = t(`app.board.voice.${key}`);
        return (
          <Pressable
            key={key}
            disabled={muted}
            onPress={() => toggleVoice(key)}
            accessibilityRole="button"
            accessibilityLabel={t('app.board.playVoice', { number: index + 1, name })}
            accessibilityState={{ selected: on, disabled: muted }}
            style={({ pressed }) => [
              styles.tile,
              {
                borderColor: on ? palette.accent : palette.line,
                backgroundColor: on ? palette.accent : palette.panel,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <View style={styles.tileTop}>
              <Text
                style={[
                  styles.tileNumber,
                  { color: on ? palette.onAccent : palette.muted, fontFamily: font },
                ]}
              >
                {String(index + 1).padStart(2, '0')}
              </Text>
              {on ? (
                <PlayingBars color={palette.onAccent} />
              ) : (
                <Ionicons name="play" size={8} color={palette.muted} />
              )}
            </View>
            <Text
              numberOfLines={2}
              style={[
                styles.tileName,
                { color: on ? palette.onAccent : palette.text, fontFamily: font },
              ]}
            >
              {name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
});

// The playing call's three bars, run on the native driver: drawn only on the
// one tile that is playing, and costing the JavaScript thread nothing.
function PlayingBars({ color }) {
  const level = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(level, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.timing(level, { toValue: 0, duration: 400, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [level]);
  const bar = (from, to) => ({
    backgroundColor: color,
    transform: [{ scaleY: level.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }],
  });
  return (
    <View
      style={styles.bars}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[styles.bar, bar(0.3, 1)]} />
      <Animated.View style={[styles.bar, bar(1, 0.3)]} />
      <Animated.View style={[styles.bar, bar(0.5, 0.9)]} />
    </View>
  );
}

export default BoardVoices;

const styles = StyleSheet.create({
  voices: { flexGrow: 1, gap: 6 },
  tile: {
    flexGrow: 1,
    width: TILE_MIN_WIDTH,
    height: VOICE_ROW_HEIGHT,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 4,
    paddingHorizontal: 6,
    justifyContent: 'space-between',
  },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tileNumber: { fontSize: 10, lineHeight: 11 },
  tileName: { fontSize: 11, lineHeight: 12 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 10, width: 10 },
  bar: { width: 3, height: 10, borderRadius: 2 },
});
