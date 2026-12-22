// The two screens that take over the whole board, each closed by the ✕ in its
// top-right corner (or the system back gesture) to bring the scoreboard back.
// Under them the match carries on: the clocks keep counting and the calls are
// still made.
//
//   BoardEntry — a team's entry (owner, 2026-12-07): nothing on the screen but
//                its name, thrown up in one quick animation after another
//                while its song plays. It closes itself when the song ends.
//   BoardHome  — the board at rest: the KhelScore wordmark and one line under
//                it, "Free Scoreboard".
//
// Speed: every movement is an `Animated` value on the native driver, started
// once — the frames are drawn on the UI thread with no JavaScript at all, so
// the board's clocks and sounds never wait on an animation. Only transform and
// opacity move. The six scenes share one value that runs 0 → 1 over a round
// and starts again natively; each scene plays its own sixth of it. (A loop of
// six values in a sequence restarted from JavaScript left the scenes at their
// hidden end after the first round — a blank screen, seen on the phone.)
// The status bar is hidden while either screen is up. The website's board plays the same scenes in CSS
// (frontend/src/scoreboard/BoardScreens.jsx); its outline scene is a flip here,
// as a phone cannot stroke text.
import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import Logo from '../common/Logo.jsx';
import { typeSize } from './boardTheme.js';

const DISPLAY = 'BarlowCondensed_700Bold';
const STAGE = '#05070D';
const LANDSCAPE = ['landscape', 'landscape-left', 'landscape-right'];
// The entry's animations, played in this order, round and round.
const SCENES = Object.freeze(['slam', 'rise', 'sweep', 'glitch', 'zoom', 'flip']);
const SCENE_MS = 1250;
const GLOW_MS = 800;
const STREAK_MS = 1900;
// A condensed capital and its spacing take about this much of the type size;
// the name is sized so it still fits the screen's width.
const LETTER_WIDTH = 0.56;
// The letters of the rising scene follow each other by this much at most, and
// all have risen within the budget however long the name is.
const LETTER_STAGGER_MS = 45;
const LETTER_BUDGET_MS = 520;
const LETTER_RISE_MS = 420;
// The wordmark's width to height.
const LOGO_ASPECT = 815 / 237;

const clamp = { extrapolate: 'clamp' };
const timing = (value, toValue, duration, easing = Easing.linear) =>
  Animated.timing(value, { toValue, duration, easing, useNativeDriver: true });

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((value) => {
        if (live) setReduce(Boolean(value));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return reduce;
}

function CloseButton({ label, onPress, color }) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="board-screen-close"
      hitSlop={12}
      style={({ pressed }) => [
        styles.close,
        { top: insets.top + 16, right: insets.right + 16, opacity: pressed ? 1 : 0.6 },
      ]}
    >
      <Ionicons name="close" size={26} color={color} />
    </Pressable>
  );
}

// Each scene's look over its own progress, 0 → 1. A scene is hidden at both
// ends, so the six can share one spot and only the one playing shows.
function sceneStyle(name, p, { width, size }) {
  const at = (input, output) => p.interpolate({ inputRange: input, outputRange: output, ...clamp });
  switch (name) {
    case 'slam':
      return {
        opacity: at([0, 0.16, 0.82, 1], [0, 1, 1, 0]),
        transform: [
          { scale: at([0, 0.16, 0.24, 0.3, 0.82, 1], [2.8, 0.92, 1.04, 1, 1.04, 1.3]) },
          { translateX: at([0.2, 0.24, 0.3, 0.36], [0, -width * 0.01, width * 0.01, 0]) },
        ],
      };
    case 'rise':
      return {
        opacity: at([0, 0.82, 1], [1, 1, 0]),
        transform: [{ translateY: at([0.82, 1], [0, -size * 0.12]) }],
      };
    case 'sweep':
      return {
        opacity: at([0, 0.22, 0.76, 1], [0, 1, 1, 0]),
        transform: [
          { translateX: at([0, 0.22, 0.3, 0.76, 1], [-width * 1.1, width * 0.02, 0, 0, width * 1.1]) },
          { rotate: at([0, 0.22, 0.3, 0.76, 1], ['-6deg', '2deg', '0deg', '0deg', '6deg']) },
        ],
      };
    case 'glitch':
      // Held values between near-equal stops: the jumps of a bad signal.
      return {
        opacity: at(
          [0, 0.08, 0.081, 0.14, 0.141, 0.2, 0.201, 0.56, 0.561, 0.6, 0.601, 0.88, 0.94, 1],
          [0, 0, 1, 1, 0.4, 0.4, 1, 1, 0.6, 0.6, 1, 1, 0.3, 0],
        ),
        transform: [
          {
            translateX: at(
              [0, 0.08, 0.081, 0.14, 0.141, 0.2, 0.201, 0.56, 0.561, 0.6, 0.601, 0.64],
              [0, 0, -width * 0.03, -width * 0.03, width * 0.03, width * 0.03, 0, 0, width * 0.02, width * 0.02, -width * 0.02, 0],
            ),
          },
          { scaleY: at([0, 0.88, 0.94, 1], [1, 1, 0.2, 0.05]) },
        ],
      };
    case 'zoom':
      return {
        opacity: at([0, 0.28, 0.78, 1], [0, 1, 1, 0]),
        transform: [
          { scale: at([0, 0.28, 0.36, 0.78, 1], [0.2, 1.06, 1, 1, 4]) },
          { rotate: at([0, 0.28, 0.36], ['-8deg', '1deg', '0deg']) },
        ],
      };
    default:
      // flip
      return {
        opacity: at([0, 0.1, 0.85, 1], [0, 1, 1, 0]),
        transform: [
          { perspective: 800 },
          { rotateX: at([0, 0.25, 0.8, 1], ['90deg', '0deg', '0deg', '-90deg']) },
        ],
      };
  }
}

export const BoardEntry = memo(function BoardEntry({ name, accent, onClose }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const round = useMemo(() => new Animated.Value(0), []);
  const scenes = useMemo(
    () =>
      SCENES.map((_, index) =>
        round.interpolate({
          inputRange: [index / SCENES.length, (index + 1) / SCENES.length],
          outputRange: [0, 1],
          ...clamp,
        }),
      ),
    [round],
  );
  const glow = useMemo(() => new Animated.Value(0), []);
  const streak = useMemo(() => new Animated.Value(0), []);

  const letters = [...name.toUpperCase()];
  const size = typeSize(
    Math.round(Math.min(height * 0.34, (width * 0.88) / (Math.max(letters.length, 4) * LETTER_WIDTH))),
  );
  const stagger = Math.min(LETTER_STAGGER_MS, LETTER_BUDGET_MS / letters.length);

  useEffect(() => {
    if (reduceMotion) return undefined;
    const loops = [
      Animated.loop(timing(round, 1, SCENE_MS * SCENES.length)),
      Animated.loop(
        Animated.sequence([
          timing(glow, 1, GLOW_MS, Easing.inOut(Easing.ease)),
          timing(glow, 0, GLOW_MS, Easing.inOut(Easing.ease)),
        ]),
      ),
      Animated.loop(timing(streak, 1, STREAK_MS, Easing.inOut(Easing.cubic))),
    ];
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [reduceMotion, round, glow, streak]);

  const nameStyle = [
    styles.entryName,
    {
      fontSize: size,
      lineHeight: size * 1.05,
      letterSpacing: size * 0.04,
      textShadowColor: accent,
    },
  ];

  return (
    <Modal
      visible
      animationType="fade"
      onRequestClose={onClose}
      supportedOrientations={LANDSCAPE}
      statusBarTranslucent
    >
      <StatusBar hidden />
      <View style={styles.entry} accessibilityLabel={name} testID="board-entry">
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.8] }),
              transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.05] }) }],
            },
          ]}
        >
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="entryGlow" cx="50%" cy="50%" r="55%">
                <Stop offset="0" stopColor={accent} stopOpacity="0.75" />
                <Stop offset="1" stopColor={accent} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#entryGlow)" />
          </Svg>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.streak,
            {
              width: width * 0.18,
              height: height * 2,
              top: -height * 0.5,
              transform: [
                { translateX: streak.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.3, width * 1.3] }) },
                { rotate: '20deg' },
              ],
            },
          ]}
        />

        {reduceMotion ? (
          <Text style={nameStyle}>{letters.join('')}</Text>
        ) : (
          SCENES.map((scene, index) => {
            const progress = scenes[index];
            const style = sceneStyle(scene, progress, { width, size });
            if (scene !== 'rise') {
              return (
                <Animated.Text key={scene} style={[nameStyle, styles.layer, style]}>
                  {letters.join('')}
                </Animated.Text>
              );
            }
            return (
              <Animated.View key={scene} style={[styles.layer, styles.letters, style]}>
                {letters.map((letter, at) => {
                  const start = (at * stagger) / SCENE_MS;
                  const end = start + LETTER_RISE_MS / SCENE_MS;
                  const move = (output) =>
                    progress.interpolate({ inputRange: [start, end], outputRange: output, ...clamp });
                  return (
                    // A name's letters never move between renders, so their place is their key.
                    <Animated.Text
                      key={at}
                      style={[
                        nameStyle,
                        {
                          opacity: move([0, 1]),
                          transform: [{ translateY: move([size * 0.7, 0]) }, { rotate: move(['10deg', '0deg']) }],
                        },
                      ]}
                    >
                      {letter}
                    </Animated.Text>
                  );
                })}
              </Animated.View>
            );
          })
        )}

        <CloseButton label={t('common.close')} onPress={onClose} color="#FFFFFF" />
      </View>
    </Modal>
  );
});

export const BoardHome = memo(function BoardHome({ palette, onClose }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const shown = useMemo(() => new Animated.Value(0), []);
  useEffect(() => {
    timing(shown, 1, 450, Easing.out(Easing.ease)).start();
  }, [shown]);
  const logoWidth = Math.min(width * 0.7, height * 1.2);
  const lineSize = typeSize(Math.round(Math.min(height * 0.07, width * 0.06)));

  return (
    <Modal
      visible
      animationType="fade"
      onRequestClose={onClose}
      supportedOrientations={LANDSCAPE}
      statusBarTranslucent
    >
      <StatusBar hidden />
      <View
        style={[styles.home, { backgroundColor: palette.page }]}
        accessibilityLabel={t('app.board.home')}
        testID="board-home-screen"
      >
        <Animated.View
          style={[
            styles.homeContent,
            {
              opacity: shown,
              transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }],
            },
          ]}
        >
          <Logo
            height={Math.round(logoWidth / LOGO_ASPECT)}
            color={palette.text}
            background={palette.page}
            title="KhelScore"
          />
          <Text
            style={{
              fontFamily: DISPLAY,
              fontSize: lineSize,
              letterSpacing: lineSize * 0.32,
              paddingLeft: lineSize * 0.32,
              color: palette.muted,
            }}
          >
            {t('app.board.homeLine').toUpperCase()}
          </Text>
        </Animated.View>
        <CloseButton label={t('common.close')} onPress={onClose} color={palette.controlText} />
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  entry: {
    flex: 1,
    backgroundColor: STAGE,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  streak: { position: 'absolute', left: 0, backgroundColor: 'rgba(255,255,255,0.08)' },
  entryName: {
    fontFamily: DISPLAY,
    color: '#FFFFFF',
    textAlign: 'center',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
    includeFontPadding: false,
  },
  layer: { position: 'absolute' },
  letters: { flexDirection: 'row' },
  home: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  homeContent: { alignItems: 'center', gap: 18 },
  close: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(127,127,127,0.16)',
  },
});
