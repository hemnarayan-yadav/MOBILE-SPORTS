// One team's half of the board: the name, with the team's entry-song button
// beside it, the score, and the two buttons that move it.
//
// **Name at the top, the score below it, with its buttons** — level with the
// score on either side (the owner's layout), or, on a squarer screen where the
// card is narrow (`scale.stepsBelow`), in a row under it so the score has the
// card's whole width. The two cards mirror each other (owner, 2026-12-07): the
// + sits at the board's outer edge on both — the left card's left, the right
// card's right — and the − at the edge nearer the middle.
//
// Memoized, and given nothing but primitives and stable callbacks, so a ticking
// clock never repaints it. The score is the largest thing on the screen because
// it is the one thing the crowd is reading.
//
// Scoring is one point at a time, on the owner's decision — a raid worth three
// is three taps, which is one rule to remember instead of three buttons to aim
// at — with a minus for the tap that should not have happened.
import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { typeSize } from './boardTheme.js';

const DISPLAY = 'BarlowCondensed_700Bold';
const QUIET = 0.25;
// The widest figure of the display face (its "4") is 0.484 of the type size;
// with a little to spare, each figure of the score is given this much width. A
// score that would not fit between its buttons at full size — "10" on a narrow
// phone, say — is drawn smaller rather than cut short with an ellipsis.
const FIGURE_WIDTH = 0.52;
// The score is always sized for at least two figures, so it keeps one size
// from 0 to 99 instead of shrinking as it reaches ten.
const MIN_FIGURES = 2;
// A capital of the display face, with the name's letter spacing, takes about
// half its type size; a name that would not fit beside its song button at full
// size is drawn smaller, never cut short.
const NAME_LETTER_WIDTH = 0.56;
// Two taps this close together play the entry song; one alone does nothing,
// so a brush of the button never starts it in the middle of a raid.
const DOUBLE_TAP_MS = 400;

function StepButton({ label, accessibilityLabel, onPress, size, borderColor, color }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={12}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 3,
        borderWidth: 1,
        borderColor,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 1 : QUIET,
      })}
    >
      <Text style={{ fontSize: size * 0.58, fontWeight: '600', lineHeight: size * 0.7, color }}>
        {label}
      </Text>
    </Pressable>
  );
}

function EntryButton({ label, onPlay, size, color }) {
  const lastTap = useRef(0);
  const onPress = () => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      onPlay();
    } else {
      lastTap.current = now;
    }
  };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="board-entry-song"
      hitSlop={8}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 1 : QUIET,
      })}
    >
      <Ionicons name="musical-notes" size={Math.round(size * 0.5)} color={color} />
    </Pressable>
  );
}

const BoardSide = memo(function BoardSide({
  side,
  name,
  score,
  placeholder,
  scoreLabel,
  addLabel,
  removeLabel,
  entryLabel,
  palette,
  scale,
  onAdd,
  onRemove,
  onRename,
  onEntry,
}) {
  const accent = side === 'A' ? palette.teamA : palette.teamB;
  // The left card lays out left to right, the right card mirrored.
  const outward = side === 'A' ? 'row' : 'row-reverse';

  // The score's box and the name's row, each measured once per layout (not per
  // tick or tap).
  const [boxWidth, setBoxWidth] = useState(0);
  const [headWidth, setHeadWidth] = useState(0);
  const onBoxLayout = useCallback((event) => setBoxWidth(event.nativeEvent.layout.width), []);
  const onHeadLayout = useCallback((event) => setHeadWidth(event.nativeEvent.layout.width), []);

  const figures = Math.max(MIN_FIGURES, String(score).length);
  // Both sizes below are worked out from a measured box, which can be too
  // narrow to give a positive one (see typeSize in boardTheme.js).
  const scoreSize = boxWidth
    ? typeSize(Math.min(scale.score, Math.floor(boxWidth / (figures * FIGURE_WIDTH))))
    : scale.score;

  const shownName = (name || placeholder).toUpperCase();
  const nameGap = scale.gutter * 0.15;
  const namePadding = scale.gutter * 0.3;
  const nameRoom = headWidth - 2 * namePadding - scale.entry - nameGap;
  const nameSize = headWidth
    ? typeSize(
        Math.min(scale.teamName, Math.floor(nameRoom / (Math.max(shownName.length, 1) * NAME_LETTER_WIDTH))),
      )
    : scale.teamName;

  const addButton = (
    <StepButton
      label="+"
      accessibilityLabel={addLabel}
      onPress={onAdd}
      size={scale.step}
      borderColor={accent}
      color={accent}
    />
  );
  const removeButton = (
    <StepButton
      label="−"
      accessibilityLabel={removeLabel}
      onPress={onRemove}
      size={scale.step}
      borderColor={palette.control}
      color={palette.controlText}
    />
  );

  return (
    <View
      style={[
        styles.side,
        {
          backgroundColor: palette.panel,
          borderColor: palette.line,
          borderRadius: Math.round(scale.control * 0.8),
          paddingVertical: scale.gutterV,
        },
      ]}
    >
      {/* The name, its accent rule under it, and the song button on its outer
          side; the three are centred on the card as one. */}
      <View
        style={[styles.head, { paddingHorizontal: namePadding }]}
        onLayout={onHeadLayout}
        testID="board-name-row"
      >
        <View style={{ flexDirection: outward, alignItems: 'center', gap: nameGap, maxWidth: '100%' }}>
          <EntryButton label={entryLabel} onPlay={onEntry} size={scale.entry} color={accent} />
          <View style={styles.nameColumn}>
            <Pressable
              onPress={onRename}
              accessibilityRole="button"
              accessibilityLabel={name || placeholder}
              hitSlop={8}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: DISPLAY,
                  fontSize: nameSize,
                  // A fixed line, so a long name drawn smaller leaves both scores level.
                  lineHeight: scale.teamName * 1.05,
                  letterSpacing: nameSize * 0.06,
                  color: name ? palette.text : palette.faint,
                  textAlign: 'center',
                }}
              >
                {shownName}
              </Text>
            </Pressable>

            {/* The design's accent rule under the name. */}
            <View
              style={{
                width: scale.teamName,
                height: 5,
                borderRadius: 3,
                backgroundColor: accent,
                marginTop: 5,
              }}
            />
          </View>
        </View>
      </View>

      {/* The score takes whatever the name leaves, with the + at the card's
          outer edge and the − at its inner one. */}
      <View
        style={[
          styles.scoreArea,
          {
            flexDirection: scale.stepsBelow ? 'column' : outward,
            alignItems: scale.stepsBelow ? 'stretch' : 'center',
            paddingHorizontal: scale.gutter * 0.3,
          },
        ]}
      >
        {scale.stepsBelow ? null : addButton}
        <View style={styles.scoreBox} onLayout={onBoxLayout} testID="board-score-box">
          <Text
            accessibilityLabel={`${scoreLabel}: ${score}`}
            numberOfLines={1}
            ellipsizeMode="clip"
            style={{
              fontFamily: DISPLAY,
              fontSize: scoreSize,
              lineHeight: scoreSize * 0.88,
              color: palette.text,
              fontVariant: ['tabular-nums'],
            }}
          >
            {score}
          </Text>
        </View>
        {scale.stepsBelow ? (
          <View
            testID="board-steps-below"
            style={{ flexDirection: outward, justifyContent: 'space-between' }}
          >
            {addButton}
            {removeButton}
          </View>
        ) : (
          removeButton
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  side: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    borderWidth: 1,
  },
  head: { alignItems: 'center', alignSelf: 'stretch' },
  nameColumn: { alignItems: 'center', minWidth: 0, flexShrink: 1 },
  scoreArea: { flex: 1, alignSelf: 'stretch' },
  scoreBox: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center' },
});

export default BoardSide;
