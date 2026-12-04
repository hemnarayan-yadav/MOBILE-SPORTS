// The console's top band: each side's code, score and role, and between them
// the match clock — one tap starts or pauses it.
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTickingValue } from '../../../hooks/useTickingValue.js';
import { serverNow } from '../../../lib/serverClock.js';
import { clockRemainingSeconds, formatClock } from '../../../utils/format.js';
import { CONSOLE_COLORS, MAX_FONT_SCALE, RIPPLE_ON_DARK } from './consoleStyles.js';

// The time left in the half, ticking by itself. Only this text re-renders as
// the seconds go by.
const MatchClockText = memo(function MatchClockText({ elapsedMs, runningSince, totalSeconds }) {
  const text = useTickingValue(
    () =>
      formatClock(clockRemainingSeconds({ elapsedMs, runningSince }, totalSeconds, serverNow())),
    Boolean(runningSince),
  );
  return (
    <Text style={styles.clock} maxFontSizeMultiplier={MAX_FONT_SCALE}>
      {text}
    </Text>
  );
});

function TeamCell({ side, code, score, role, raiding, onPress, label }) {
  return (
    <Pressable
      onPress={onPress ? () => onPress(side) : undefined}
      disabled={!onPress}
      android_ripple={RIPPLE_ON_DARK}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? label : undefined}
      style={[
        styles.cell,
        raiding ? styles.cellRaiding : styles.cellDefending,
        side === 'B' && styles.cellRight,
      ]}
    >
      <Text style={styles.code} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {code}
      </Text>
      <Text style={styles.score} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {score}
      </Text>
      <Text style={styles.role} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {role}
      </Text>
    </Pressable>
  );
}

function ConsoleHeader({
  teams,
  half,
  status,
  clock,
  onClockPress,
  clockLabel,
  tapSide,
  onTeamPress,
  tapSideLabel,
}) {
  const cell = (side) => ({
    ...teams[side],
    onPress: tapSide === side ? onTeamPress : undefined,
    label: tapSideLabel,
  });
  return (
    <View style={styles.header}>
      <TeamCell side="A" {...cell('A')} />
      <Pressable
        onPress={onClockPress}
        disabled={!onClockPress}
        android_ripple={RIPPLE_ON_DARK}
        style={styles.clockButton}
        accessibilityRole="button"
        accessibilityLabel={clockLabel}
      >
        <Text style={styles.half} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {half}
        </Text>
        <MatchClockText {...clock} />
        <Text style={styles.status} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {status}
        </Text>
      </Pressable>
      <TeamCell side="B" {...cell('B')} />
    </View>
  );
}

export default memo(ConsoleHeader);

const styles = StyleSheet.create({
  header: { flexDirection: 'row' },
  cell: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 5,
    paddingHorizontal: 10,
    gap: 1,
    alignItems: 'flex-start',
  },
  cellRight: { alignItems: 'flex-end' },
  cellRaiding: { backgroundColor: CONSOLE_COLORS.raiding },
  cellDefending: { backgroundColor: CONSOLE_COLORS.defending },
  code: { fontSize: 14, fontWeight: '700', color: CONSOLE_COLORS.paper },
  score: { fontSize: 44, lineHeight: 46, fontWeight: '800', color: CONSOLE_COLORS.paper },
  role: {
    fontSize: 12,
    fontWeight: '700',
    color: CONSOLE_COLORS.paper,
    textTransform: 'uppercase',
  },
  clockButton: {
    width: 104,
    backgroundColor: CONSOLE_COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  half: { fontSize: 12, fontWeight: '600', color: CONSOLE_COLORS.paper },
  clock: {
    fontSize: 30,
    lineHeight: 32,
    fontWeight: '800',
    color: CONSOLE_COLORS.paper,
    fontVariant: ['tabular-nums'],
  },
  status: { fontSize: 12, fontWeight: '700', color: CONSOLE_COLORS.clockCue },
});
