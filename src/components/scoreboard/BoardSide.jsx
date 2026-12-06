// One team's half of the board: the name, the score, and the two buttons that
// move it.
//
// **Name at the top, the score below it, flanked by its buttons** — the + at
// the card's left edge and the − at its right, both level with the score (the
// owner's layout). With no row of buttons under it, the score takes the whole
// height the name leaves, which is what lets it be as large as it is.
//
// Memoized, and given nothing but primitives and stable callbacks, so a ticking
// clock never repaints it. The score is the largest thing on the screen because
// it is the one thing the crowd is reading.
//
// Scoring is one point at a time, on the owner's decision — a raid worth three
// is three taps, which is one rule to remember instead of three buttons to aim
// at — with a minus for the tap that should not have happened.
//
import { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const DISPLAY = 'BarlowCondensed_700Bold';
const QUIET = 0.25;
// The widest figure of the display face (its "4") is 0.484 of the type size;
// with a little to spare, each figure of the score is given this much width. A
// score that would not fit between its buttons at full size — "10" on a narrow
// phone, say — is drawn smaller rather than cut short with an ellipsis.
const FIGURE_WIDTH = 0.52;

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

const BoardSide = memo(function BoardSide({
  side,
  name,
  score,
  placeholder,
  scoreLabel,
  addLabel,
  removeLabel,
  palette,
  scale,
  onAdd,
  onRemove,
  onRename,
}) {
  const accent = side === 'A' ? palette.teamA : palette.teamB;
  // The score's box width, measured once per layout (not per tick or tap).
  const [boxWidth, setBoxWidth] = useState(0);
  const onBoxLayout = useCallback((event) => setBoxWidth(event.nativeEvent.layout.width), []);
  const figures = String(score).length;
  const scoreSize = boxWidth
    ? Math.min(scale.score, Math.floor(boxWidth / (figures * FIGURE_WIDTH)))
    : scale.score;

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
      <View style={styles.head}>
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
              fontSize: scale.teamName,
              lineHeight: scale.teamName * 1.05,
              letterSpacing: scale.teamName * 0.06,
              color: name ? palette.text : palette.faint,
              textAlign: 'center',
            }}
          >
            {(name || placeholder).toUpperCase()}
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

      {/* The score takes whatever the name leaves, with the + level with it at
          the left edge and the − at the right. */}
      <View style={[styles.scoreRow, { paddingHorizontal: scale.gutter * 0.6 }]}>
        <StepButton
          label="+"
          accessibilityLabel={addLabel}
          onPress={onAdd}
          size={scale.step}
          borderColor={accent}
          color={accent}
        />
        <View style={styles.scoreBox} onLayout={onBoxLayout}>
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
        <StepButton
          label="−"
          accessibilityLabel={removeLabel}
          onPress={onRemove}
          size={scale.step}
          borderColor={palette.control}
          color={palette.controlText}
        />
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
  scoreRow: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center' },
  scoreBox: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center' },
});

export default BoardSide;
