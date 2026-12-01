// Screen building blocks after the web's Layout.jsx: a titled section, a stat
// tile, a card, a back header for stack screens, and a horizontal tab strip.
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MIN_TOUCH, RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import AppText from './AppText.jsx';
import { BackHomeButtons } from './NavButtons.jsx';

export function Card({ children, style }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}
    >
      {children}
    </View>
  );
}

export function Section({ title, action, children }) {
  const router = useRouter();
  return (
    <View style={styles.section}>
      {title || action ? (
        <View style={styles.sectionHead}>
          {title ? (
            <AppText variant="title" display accessibilityRole="header" style={styles.flex}>
              {title}
            </AppText>
          ) : null}
          {action ? (
            <Pressable
              onPress={() => router.push(action.to)}
              accessibilityRole="link"
              style={styles.action}
            >
              <AppText weight="semibold" tone="brandStrong">
                {action.label} ›
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function StatTile({ label, value, hint }) {
  return (
    <Card style={styles.tile}>
      <AppText variant="label" tone="muted" numberOfLines={1}>
        {label}
      </AppText>
      <AppText variant="score">{value}</AppText>
      {hint ? (
        <AppText variant="small" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </Card>
  );
}

// Two tiles per row.
export function TileGrid({ children }) {
  return <View style={styles.grid}>{children}</View>;
}

// Back action and title for a stack screen that is not a form (lists and detail
// screens use it inside their own scroll view).
//
// Home sits beside Back because this app is read by following links: a
// tournament leads to a team, the team to a player, the player to another
// match. Four screens deep, Back is four taps from where somebody wanted to
// be — so the way out is one tap, and it empties the stack rather than
// stacking home on top of it.
export function BackHeader({ title }) {
  return (
    <View style={styles.backHeader}>
      <BackHomeButtons />
      {title ? (
        <AppText variant="heading" accessibilityRole="header">
          {title}
        </AppText>
      ) : null}
    </View>
  );
}

// The top of a list screen, as the web's ListHeader: the name and how many there
// are in one row, and one line about them. `back` is for a screen reached by a
// link; a tab has its bar below instead.
export function ListHeader({ title, count, subtitle, back = false }) {
  const { colors } = useTheme();
  return (
    <View style={styles.backHeader}>
      {back ? <BackHomeButtons /> : null}
      <View style={styles.listTitle}>
        <AppText variant="heading" accessibilityRole="header">
          {title}
        </AppText>
        {count ? (
          <View style={[styles.count, { backgroundColor: colors.surface2 }]}>
            <AppText variant="label" weight="bold" tone="info">
              {count}
            </AppText>
          </View>
        ) : null}
      </View>
      {subtitle ? (
        <AppText variant="small" tone="muted">
          {subtitle}
        </AppText>
      ) : null}
    </View>
  );
}

// A row of tabs that scrolls sideways when it does not fit (the web's <Tabs>).
export function TabStrip({ tabs, value, onChange, label }) {
  const { colors } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={label}
      contentContainerStyle={styles.tabs}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onChange(tab.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[
              styles.tab,
              {
                backgroundColor: active ? colors.ink : colors.surface2,
                borderColor: active ? colors.ink : colors.border,
              },
            ]}
          >
            {/* One line, and the tab never shrinks: a Devanagari label is
                longer than its English twin, and the Hindi ranking tabs were
                wrapping and showing only their first word ("बेस्ट"). */}
            <AppText weight="semibold" tone={active ? 'onInk' : 'muted'} numberOfLines={1}>
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: RADII.xxl, padding: SPACING.lg, gap: SPACING.sm },
  section: { gap: SPACING.md },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  flex: { flex: 1 },
  action: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  tile: { flexBasis: '47%', flexGrow: 1, padding: SPACING.md, gap: SPACING.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  backHeader: { gap: SPACING.xs },
  listTitle: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: SPACING.sm },
  count: { borderRadius: RADII.full, paddingHorizontal: 10, paddingVertical: 3 },
  // The gap keeps Back and Home apart when the header sits in a row of its own
  // (a detail screen's top bar beside its share buttons), where it shrinks to
  // its content and `space-between` has no room to work.
  tabs: { gap: SPACING.sm, paddingVertical: SPACING.xs },
  tab: {
    minHeight: MIN_TOUCH - 4,
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.full,
    borderWidth: 1,
    // The strip scrolls sideways, so a tab keeps the width its label needs
    // instead of being squeezed by the ones beside it.
    flexShrink: 0,
  },
});
