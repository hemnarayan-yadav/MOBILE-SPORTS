// The bottom bar: Undo, More, Bonus and the one big button that records the
// raid. What the big button says is what the engine will record — a touch
// count, a tackle, an empty raid, a failed do-or-die — so the scorer reads the
// outcome before committing it.
//
// Undo and the big button answer on release (`onPress`), because each records
// something; Bonus answers on touch-down, like a chip.
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CONSOLE_COLORS, MAX_FONT_SCALE, RIPPLE, RIPPLE_ON_DARK } from './consoleStyles.js';

function ConsoleFooter({ canUndo, onUndo, onMore, bonus, onBonus, primary, onPrimary, labels }) {
  const primaryStyle = primaryStyles[primary.kind];
  const primaryText = primary.kind === 'none' ? styles.primaryTextMuted : styles.primaryText;
  return (
    <View style={styles.bar}>
      <Pressable
        onPress={onUndo}
        disabled={!canUndo}
        android_ripple={RIPPLE}
        style={canUndo ? styles.undo : styles.undoDisabled}
        accessibilityRole="button"
      >
        <Text
          style={canUndo ? styles.smallLabel : styles.smallLabelDisabled}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {labels.undo}
        </Text>
      </Pressable>
      <Pressable
        onPress={onMore}
        disabled={!onMore}
        android_ripple={RIPPLE}
        style={onMore ? styles.more : styles.moreDisabled}
        accessibilityRole="button"
      >
        <Text
          style={onMore ? styles.smallLabel : styles.smallLabelDisabled}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {labels.more}
        </Text>
      </Pressable>
      <Pressable
        onPressIn={onBonus}
        disabled={bonus.state === 'unavailable'}
        android_ripple={bonus.state === 'on' ? RIPPLE_ON_DARK : RIPPLE}
        style={bonusStyles[bonus.state]}
        accessibilityRole="button"
        accessibilityState={{
          selected: bonus.state === 'on',
          disabled: bonus.state === 'unavailable',
        }}
      >
        <Text style={bonusText[bonus.state].main} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {labels.bonus}
        </Text>
        {bonus.sub ? (
          <Text style={bonusText[bonus.state].sub} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {bonus.sub}
          </Text>
        ) : null}
      </Pressable>
      <Pressable
        onPress={onPrimary}
        disabled={primary.kind === 'none'}
        android_ripple={RIPPLE_ON_DARK}
        style={primaryStyle}
        accessibilityRole="button"
      >
        <Text style={[styles.primaryLabel, primaryText]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {primary.label}
        </Text>
        <Text
          style={[styles.primaryMain, primaryText]}
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {primary.main}
        </Text>
      </Pressable>
    </View>
  );
}

export default memo(ConsoleFooter);

const square = {
  width: 58,
  height: 60,
  borderRadius: 6,
  borderWidth: 2,
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: CONSOLE_COLORS.paper,
  overflow: 'hidden',
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    backgroundColor: CONSOLE_COLORS.paper,
    borderTopWidth: 2,
    borderTopColor: CONSOLE_COLORS.ink,
  },
  undo: { ...square, borderColor: CONSOLE_COLORS.ink },
  undoDisabled: { ...square, borderColor: '#BBBBBB' },
  more: { ...square, borderColor: CONSOLE_COLORS.idleBorder },
  moreDisabled: { ...square, borderColor: '#BBBBBB' },
  smallLabel: { fontSize: 14, fontWeight: '700', color: CONSOLE_COLORS.ink },
  smallLabelDisabled: { fontSize: 14, fontWeight: '700', color: '#999999' },
  primaryLabel: { fontSize: 12, fontWeight: '700' },
  primaryMain: { fontSize: 17, lineHeight: 20, fontWeight: '800' },
  primaryText: { color: CONSOLE_COLORS.paper },
  primaryTextMuted: { color: CONSOLE_COLORS.muted },
});

const primaryBase = {
  flex: 1,
  minWidth: 0,
  height: 60,
  borderRadius: 6,
  borderWidth: 2,
  paddingHorizontal: 4,
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden',
};

// The big button's colour by what it will record: nothing yet (no raider), a
// raid with points in it, a failed do-or-die, an empty raid.
const primaryStyles = StyleSheet.create({
  none: {
    ...primaryBase,
    backgroundColor: CONSOLE_COLORS.disabledFill,
    borderColor: CONSOLE_COLORS.disabledBorder,
  },
  complete: {
    ...primaryBase,
    backgroundColor: CONSOLE_COLORS.raiding,
    borderColor: CONSOLE_COLORS.ink,
  },
  doOrDie: {
    ...primaryBase,
    backgroundColor: CONSOLE_COLORS.danger,
    borderColor: CONSOLE_COLORS.ink,
  },
  empty: {
    ...primaryBase,
    backgroundColor: CONSOLE_COLORS.defending,
    borderColor: CONSOLE_COLORS.ink,
  },
});

const bonusBase = {
  // Named even where it is solid (see consoleStyles.js, chipBase).
  borderStyle: 'solid',
  width: 70,
  height: 60,
  borderRadius: 6,
  borderWidth: 2,
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden',
};

const bonusStyles = StyleSheet.create({
  unavailable: {
    ...bonusBase,
    borderStyle: 'dashed',
    borderColor: CONSOLE_COLORS.disabledBorder,
    backgroundColor: '#EEEEEE',
  },
  on: { ...bonusBase, borderColor: CONSOLE_COLORS.ink, backgroundColor: CONSOLE_COLORS.touch },
  off: {
    ...bonusBase,
    borderColor: CONSOLE_COLORS.idleBorder,
    backgroundColor: CONSOLE_COLORS.paper,
  },
});

const bonusText = {
  unavailable: StyleSheet.create({
    main: { fontSize: 15, fontWeight: '800', color: '#666666' },
    sub: { fontSize: 11, fontWeight: '600', color: '#666666' },
  }),
  on: StyleSheet.create({
    main: { fontSize: 15, fontWeight: '800', color: CONSOLE_COLORS.paper },
    sub: { fontSize: 11, fontWeight: '600', color: CONSOLE_COLORS.paper },
  }),
  off: StyleSheet.create({
    main: { fontSize: 15, fontWeight: '800', color: CONSOLE_COLORS.ink },
    sub: { fontSize: 11, fontWeight: '600', color: CONSOLE_COLORS.ink },
  }),
};
