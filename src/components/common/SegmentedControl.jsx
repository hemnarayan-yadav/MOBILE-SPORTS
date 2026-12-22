import { Pressable, StyleSheet, View } from 'react-native';
import { MIN_TOUCH, RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import AppText from './AppText.jsx';

// One choice out of a few, like the web's <SegmentedControl>.
export default function SegmentedControl({ label, value, onChange, options }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.group, { backgroundColor: colors.surface2 }]}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            style={[styles.segment, active && { backgroundColor: colors.surface }]}
          >
            <AppText
              weight="semibold"
              tone={active ? 'text' : 'muted'}
              numberOfLines={2}
              style={styles.label}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', borderRadius: RADII.md, padding: 3 },
  segment: {
    flex: 1,
    minHeight: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.sm,
    // A long option (a team's full name) wraps inside its own segment rather
    // than running past it (owner, 2026-12-22).
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  label: { textAlign: 'center' },
});
