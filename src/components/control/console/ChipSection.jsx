// One of the console's three rows — Raid list, Touch point, Tackle point — and
// its player chips, four to a line.
//
// Speed is the whole point of this file. A chip is memoized and takes only
// primitives, so a tap repaints the one chip it changed; the chips' styles are
// prepared once (consoleStyles.js); the row's list is worked out once per side
// by the console, never per chip. A chip answers on touch-down (`onPressIn`)
// rather than on release, and Android draws the ripple itself, so the scorer
// feels the tap before the finger has left the glass. A chip is keyed by its
// place in the row, not by its player: when a raid ends and the sides swap,
// every row shows the other team, and the same native chips are relabelled
// rather than all torn down and built again — that rebuild cost a frame of up
// to ~100 ms on each commit (measured on a release build, 2026-12-03).
//
// Relabelling still cost a commit 43–69 ms: every chip's text changed, and
// Android re-recorded every chip. So each row now holds a grid for **both**
// teams, one over the other, and a swap only changes which is seen: the
// unseen grid is transparent, takes no touch, and is hidden from screen
// readers, but keeps its layout and its drawing, so showing it again costs
// two property changes instead of a repaint of every chip. (`display: 'none'`
// would drop the hidden grid's layout and bring the cost back.) The grids are
// keyed by team and never collapsed into their parent, so the same native
// views serve the same team for the whole match.
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  CHIP_TEXT_BY_STATE,
  FILL,
  MAX_FONT_SCALE,
  RIPPLE,
  SECTION_TONES,
  chipStyles,
} from './consoleStyles.js';

const PER_LINE = 4;
const SIDES = ['A', 'B'];
const NO_CHIPS = [];

const PlayerChip = memo(function PlayerChip({ id, number, label, fullName, state, row, onPick }) {
  const text = CHIP_TEXT_BY_STATE[state];
  return (
    <Pressable
      onPressIn={() => onPick(id)}
      disabled={state === 'out'}
      android_ripple={RIPPLE}
      style={chipStyles[row][state]}
      accessibilityRole="button"
      accessibilityLabel={fullName}
      accessibilityState={{ selected: state === 'on', disabled: state === 'out' }}
    >
      <Text style={text.number} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {number}
      </Text>
      <Text style={text.label} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {label}
      </Text>
    </Pressable>
  );
});

function lines(chips) {
  const result = [];
  for (let start = 0; start < chips.length; start += PER_LINE) {
    result.push(chips.slice(start, start + PER_LINE));
  }
  return result;
}

const ChipGrid = memo(function ChipGrid({ chips, row, shown, onPick }) {
  return (
    <View
      collapsable={false}
      style={shown ? styles.gridShown : styles.gridHidden}
      pointerEvents={shown ? 'auto' : 'none'}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!shown}
    >
      {lines(chips).map((line, index) => (
        <View key={index} style={styles.line}>
          {line.map((chip, slot) => (
            <PlayerChip key={slot} {...chip} row={row} onPick={onPick} />
          ))}
          {Array.from({ length: PER_LINE - line.length }, (_, gap) => (
            <View key={`gap-${gap}`} style={styles.gap} />
          ))}
        </View>
      ))}
    </View>
  );
});

/**
 * @param {object} props
 * @param {'raid'|'touch'|'tackle'} props.row
 * @param {'A'|'B'} props.side The team the row shows.
 * @param {Array<{id: string, number: string, label: string, fullName: string,
 *   state: 'idle'|'on'|'out'}>} props.chips That team's chips.
 * @param {Array} props.standby The other team's chips, as they will be shown
 *   when the row is theirs, kept ready underneath.
 * @param {(playerId: string) => void} props.onPick A stable function.
 */
function ChipSection({ row, title, hint, side = 'A', chips, standby = NO_CHIPS, onPick }) {
  return (
    <View style={sectionStyles[row].band}>
      <View style={styles.heading}>
        <Text style={sectionStyles[row].heading} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {title}
        </Text>
        <Text style={sectionStyles[row].heading} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {hint}
        </Text>
      </View>
      <View style={styles.grids}>
        {SIDES.map((team) => (
          <ChipGrid
            key={team}
            chips={team === side ? chips : standby}
            row={row}
            shown={team === side}
            onPick={onPick}
          />
        ))}
      </View>
    </View>
  );
}

export default memo(ChipSection);

const section = { flex: 1, minHeight: 0, paddingTop: 3, paddingHorizontal: 4, paddingBottom: 4 };
const headingText = { fontSize: 12, fontWeight: '800', textTransform: 'uppercase' };

// Each row's band and heading, built once.
const sectionStyles = Object.fromEntries(
  Object.entries(SECTION_TONES).map(([row, tone]) => [
    row,
    StyleSheet.create({
      band: { ...section, backgroundColor: tone.band },
      heading: { ...headingText, color: tone.heading },
    }),
  ]),
);

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 2 },
  grids: { flex: 1, minHeight: 0 },
  gridShown: { ...FILL, gap: 4 },
  gridHidden: { ...FILL, gap: 4, opacity: 0 },
  line: { flex: 1, flexDirection: 'row', gap: 4 },
  // An empty slot is as wide as a chip: same flex, same border, unseen.
  gap: { flex: 1, borderWidth: 2, borderColor: 'transparent', paddingHorizontal: 2 },
});
