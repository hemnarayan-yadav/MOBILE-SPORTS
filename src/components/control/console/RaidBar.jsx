// The strip under the scores: which raid this is, whether it is a do-or-die,
// and the 30-second raid clock. The strip warms as the clock runs down, and it
// is the one part of the console that ticks during a raid — a leaf, so the
// chips and the scores never re-render for time.
//
// Tapping the seconds stops the raid clock where it stands (the raid's
// duration) and tapping again lets it run on. It is this screen's own mark,
// never an engine action: the first touch or tackle stops it just the same.
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTickingValue } from '../../../hooks/useTickingValue.js';
import { serverNow } from '../../../lib/serverClock.js';
import { raidSecondsSpent } from '../../live/console/consoleDraft.js';
import { CONSOLE_COLORS, MAX_FONT_SCALE, RAID_BAR_TONES, RIPPLE } from './consoleStyles.js';

const WARM_BELOW_SECONDS = 10;
const HOT_BELOW_SECONDS = 5;

const toneOf = (secondsLeft, active) => {
  if (!active || secondsLeft > WARM_BELOW_SECONDS) return 0;
  return secondsLeft > HOT_BELOW_SECONDS ? 1 : 2;
};

const barStyles = StyleSheet.create(
  Object.fromEntries(
    RAID_BAR_TONES.map((color, index) => [
      index,
      {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 5,
        paddingHorizontal: 10,
        backgroundColor: color,
      },
    ]),
  ),
);

function RaidBar({
  title,
  tag,
  doOrDie,
  raid,
  raidSeconds,
  frozenSeconds,
  onSecondsPress,
  secondsLabel,
  secondsA11y,
}) {
  const active = Boolean(raid);
  const frozen = active && frozenSeconds !== null;
  const secondsLeft = useTickingValue(
    () => {
      if (!active) return raidSeconds;
      if (frozen) return raidSeconds - frozenSeconds;
      return raidSeconds - raidSecondsSpent(raid, raidSeconds, serverNow());
    },
    active && !frozen && Boolean(raid?.runningSince),
  );
  const tone = toneOf(secondsLeft, active);

  return (
    <View style={barStyles[tone]}>
      <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {title}
      </Text>
      <Text style={doOrDie ? styles.doOrDie : styles.tag} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {tag}
      </Text>
      <View style={styles.spacer} />
      <Pressable
        onPressIn={onSecondsPress}
        disabled={!active}
        android_ripple={RIPPLE}
        hitSlop={8}
        style={frozen ? styles.secondsFrozen : styles.secondsButton}
        accessibilityRole="button"
        accessibilityLabel={secondsA11y}
      >
        <Text
          style={[
            styles.seconds,
            tone === 2 && styles.secondsHot,
            frozen && styles.secondsOnFrozen,
          ]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {secondsLabel(secondsLeft)}
        </Text>
      </Pressable>
    </View>
  );
}

export default memo(RaidBar);

const styles = StyleSheet.create({
  title: { fontSize: 15, fontWeight: '800', color: CONSOLE_COLORS.ink, flexShrink: 1 },
  tag: { fontSize: 13, fontWeight: '600', color: CONSOLE_COLORS.muted },
  doOrDie: {
    fontSize: 13,
    fontWeight: '800',
    color: CONSOLE_COLORS.paper,
    backgroundColor: CONSOLE_COLORS.danger,
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 6,
    overflow: 'hidden',
    textTransform: 'uppercase',
  },
  spacer: { flex: 1 },
  secondsButton: {
    paddingHorizontal: 6,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  secondsFrozen: {
    paddingHorizontal: 6,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: CONSOLE_COLORS.ink,
    backgroundColor: CONSOLE_COLORS.ink,
  },
  seconds: {
    fontSize: 28,
    lineHeight: 30,
    fontWeight: '800',
    color: CONSOLE_COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  secondsHot: { color: CONSOLE_COLORS.danger },
  secondsOnFrozen: { color: CONSOLE_COLORS.paper },
});
