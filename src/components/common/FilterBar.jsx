// A list's filters behind one button, so the list starts at the top of the
// screen: the filter fields used to stand open above it, and on a phone they
// pushed the first match below the fold (owner, 2026-12-01).
//
// The row is whatever the list leads with — its search box or its tabs — and the
// button, which says how many filters are on. The fields themselves are in a
// sheet and take effect as they are chosen, and what is on stays in sight as
// chips, each one taken off with a tap.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MIN_TOUCH, RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { stateName } from '../../utils/india.js';
import AppText from './AppText.jsx';
import Button from './Button.jsx';
import Sheet from './Sheet.jsx';

/**
 * The chips of a state/district pair. Taking off the state takes the district
 * with it, as choosing another state does.
 */
export const locationChips = ({ state, district }, onChange) => [
  ...(state
    ? [{ key: 'state', label: stateName(state) ?? state, onRemove: () => onChange({ state: '', district: '' }) }]
    : []),
  ...(district
    ? [{ key: 'district', label: district, onRemove: () => onChange({ state, district: '' }) }]
    : []),
];

function FilterButton({ count, onPress }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const on = count > 0;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={on ? t('app.filter.openCount', { count }) : t('app.filter.title')}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: on ? colors.brandSoft : colors.surface,
          borderColor: on ? colors.brandStrong : colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Ionicons name="options-outline" size={22} color={on ? colors.brandStrong : colors.text} />
      {on ? (
        <View style={[styles.count, { backgroundColor: colors.brandBtn, borderColor: colors.bg }]}>
          <AppText weight="bold" tone="onBrand" style={styles.countText}>
            {count}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

function Chip({ label, onRemove }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onRemove}
      accessibilityRole="button"
      accessibilityLabel={t('app.filter.remove', { label })}
      hitSlop={6}
      style={[styles.chip, { backgroundColor: colors.surface2, borderColor: colors.border }]}
    >
      <AppText variant="small" weight="semibold" numberOfLines={1} style={styles.chipText}>
        {label}
      </AppText>
      <Ionicons name="close" size={14} color={colors.muted} />
    </Pressable>
  );
}

/**
 * `leading` is the search box or the tabs; `chips` (`{ key, label, onRemove }`)
 * are the filters that are on; `children` are the fields. `onClear` takes every
 * filter off.
 */
export default function FilterBar({ leading, chips, onClear, children }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.bar}>
      <View style={styles.row}>
        <View style={styles.leading}>{leading}</View>
        <FilterButton count={chips.length} onPress={() => setOpen(true)} />
      </View>
      {chips.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}
        >
          {chips.map(({ key, label, onRemove }) => (
            <Chip key={key} label={label} onRemove={onRemove} />
          ))}
        </ScrollView>
      ) : null}
      <Sheet open={open} onClose={() => setOpen(false)} title={t('app.filter.title')}>
        {children}
        <Button onPress={() => setOpen(false)}>{t('app.filter.show')}</Button>
        {chips.length > 0 ? (
          <Button variant="ghost" onPress={onClear}>
            {t('match.filter.clear')}
          </Button>
        ) : null}
      </Sheet>
    </View>
  );
}

const CONTROL = MIN_TOUCH + 4;
const COUNT = 20;

const styles = StyleSheet.create({
  bar: { gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  leading: { flex: 1, minWidth: 0 },
  button: {
    width: CONTROL,
    height: CONTROL,
    borderWidth: 1,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: COUNT,
    height: COUNT,
    borderRadius: COUNT / 2,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: 11, lineHeight: 14 },
  chips: { gap: SPACING.sm, paddingVertical: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: 32,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md,
    flexShrink: 0,
  },
  chipText: { maxWidth: 200 },
});
