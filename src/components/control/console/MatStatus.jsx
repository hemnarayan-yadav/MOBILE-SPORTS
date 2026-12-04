// Two lines under the raid bar: how many of each side are on the mat and who is
// out, in the order they come back in. The right edge of the first line says
// how the scorer's work stands with the server — nothing while all is sent.
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CONSOLE_COLORS, MAX_FONT_SCALE } from './consoleStyles.js';

function Line({ code, raiding, text, children }) {
  return (
    <View style={styles.line}>
      <Text style={styles.text} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        <Text style={raiding ? styles.codeRaiding : styles.code}>{code}</Text> {text}
      </Text>
      {children}
    </View>
  );
}

function MatStatus({ lines, sync, onRetry, retryLabel }) {
  return (
    <View style={styles.box}>
      <Line {...lines.A}>
        {sync ? (
          <Text
            style={sync.stopped ? styles.syncStopped : styles.sync}
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          >
            {sync.text}
          </Text>
        ) : null}
      </Line>
      <Line {...lines.B}>
        {sync?.stopped ? (
          <Pressable onPress={onRetry} hitSlop={8} accessibilityRole="button">
            <Text style={styles.retry} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {retryLabel}
            </Text>
          </Pressable>
        ) : null}
      </Line>
    </View>
  );
}

export default memo(MatStatus);

const styles = StyleSheet.create({
  box: { backgroundColor: CONSOLE_COLORS.matStatus, paddingVertical: 4, paddingHorizontal: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 20 },
  text: { flex: 1, fontSize: 13, color: CONSOLE_COLORS.ink },
  code: { fontWeight: '800', color: CONSOLE_COLORS.ink },
  codeRaiding: { fontWeight: '800', color: CONSOLE_COLORS.raidingText },
  sync: { fontSize: 12, fontWeight: '600', color: CONSOLE_COLORS.muted, flexShrink: 1 },
  syncStopped: { fontSize: 12, fontWeight: '800', color: CONSOLE_COLORS.danger, flexShrink: 1 },
  retry: {
    fontSize: 13,
    fontWeight: '800',
    color: CONSOLE_COLORS.danger,
    textDecorationLine: 'underline',
  },
});
