// Adapted from frontend/src/components/player/FormChart.jsx — design v2: a
// player's points over their latest matches, drawn in their own colour, with
// one button per match that picks the point the note talks about.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { formatDay } from '../../utils/format.js';
import AppText from '../common/AppText.jsx';
import { V2Card } from '../v2/V2Bits.jsx';
import { averageLabelSide, FORM_LAYOUTS, formAverage, formPoints, linePath, oneDecimal } from './formPoints.js';

const LAYOUT = FORM_LAYOUTS.compact;
const { width: WIDTH, height: HEIGHT, baseline: BASELINE, inset: INSET } = LAYOUT;
const CHIPS_PER_ROW = 3;
const CHIP_RADIUS = 16;
// White on the strong shade, which accentPalette keeps at 4.5:1 or better.
const ON_ACCENT = '#ffffff';

function noteFor(t, point, average) {
  const date = formatDay(point.match.playedAt);
  const diff = point.points - average;
  if (Math.abs(diff) < 0.05) return t('player.formNoteEqual', { date, count: point.points });
  const key = diff > 0 ? 'player.formNoteAbove' : 'player.formNoteBelow';
  return t(key, { date, count: point.points, diff: oneDecimal(Math.abs(diff)) });
}

const rowsOf = (items) =>
  Array.from({ length: Math.ceil(items.length / CHIPS_PER_ROW) }, (_, row) =>
    items.slice(row * CHIPS_PER_ROW, (row + 1) * CHIPS_PER_ROW),
  );

export default function FormChart({ matches, accent }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const points = formPoints(matches, LAYOUT);
  const [selected, setSelected] = useState(points.length - 1);
  const current = points[Math.min(selected, points.length - 1)];
  const { value: average, y: averageY } = formAverage(matches, LAYOUT);
  const labelAtEnd = averageLabelSide(points, averageY) === 'end';
  const line = linePath(points);
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <V2Card title={t('player.recentForm')} aside={t('player.lastMatches', { count: points.length })}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={t('player.formChartLabel', {
          points: points.map((p) => p.points).join(', '),
          average: oneDecimal(average),
        })}
      >
        <Svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} style={styles.chart}>
          {points.length > 1 ? (
            <Path d={`${line}L${last.x} ${BASELINE}L${first.x} ${BASELINE}Z`} fill={accent.alpha('base', 0.1)} />
          ) : null}
          <Path d={`M${INSET} ${BASELINE}H${WIDTH - INSET}`} stroke={colors.border} strokeWidth={1} />
          {/* An average of nothing would sit on the baseline, under the points. */}
          {average > 0 ? (
            <>
              <Path d={`M${INSET} ${averageY}H${WIDTH - INSET}`} stroke={colors.muted} strokeWidth={1} strokeDasharray="4 5" />
              <SvgText
                x={labelAtEnd ? WIDTH - INSET : INSET}
                y={averageY - 7}
                textAnchor={labelAtEnd ? 'end' : 'start'}
                fontSize="11"
                fill={colors.muted}
              >
                {t('player.formAverage', { value: oneDecimal(average) })}
              </SvgText>
            </>
          ) : null}
          {points.length > 1 ? (
            <Path d={line} fill="none" stroke={accent.base} strokeWidth={3} strokeLinecap="round" />
          ) : null}
          {points.map(({ x, y, match }) => (
            <Circle key={match.matchId} cx={x} cy={y} r={5} fill={colors.surface} stroke={accent.base} strokeWidth={3} />
          ))}
          <Path d={`M${current.x} ${current.y}V${BASELINE}`} stroke={accent.alpha('base', 0.45)} strokeWidth={1.5} />
          <Circle cx={current.x} cy={current.y} r={16} fill={accent.alpha('base', 0.2)} />
          <Circle cx={current.x} cy={current.y} r={8} fill={accent.strong} stroke={colors.surface} strokeWidth={3} />
        </Svg>
      </View>
      {rowsOf(points).map((row) => (
        <View key={row[0].match.matchId} style={styles.chipRow}>
          {row.map((point) => {
            const on = point === current;
            return (
              <Pressable
                key={point.match.matchId}
                onPress={() => setSelected(points.indexOf(point))}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[
                  styles.chip,
                  on
                    ? { backgroundColor: accent.strong, boxShadow: `0 8px 20px ${accent.alpha('base', 0.35)}` }
                    : { backgroundColor: accent.alpha('base', 0.1) },
                ]}
              >
                <AppText display weight="bold" style={[styles.chipPoints, on && styles.onAccent]}>
                  {point.points}
                </AppText>
                <AppText variant="small" style={on ? styles.onAccent : null}>
                  {formatDay(point.match.playedAt)}
                </AppText>
              </Pressable>
            );
          })}
          {Array.from({ length: CHIPS_PER_ROW - row.length }, (_, index) => (
            <View key={`gap-${index}`} style={styles.flex} />
          ))}
        </View>
      ))}
      <AppText variant="small" tone="muted" accessibilityLiveRegion="polite" style={styles.note}>
        {noteFor(t, current, average)}
      </AppText>
    </V2Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chart: { width: '100%', aspectRatio: WIDTH / HEIGHT },
  chipRow: { flexDirection: 'row', gap: 10 },
  chip: {
    flex: 1,
    minHeight: 64,
    borderRadius: CHIP_RADIUS,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: SPACING.xs,
  },
  chipPoints: { fontSize: 28, lineHeight: 30 },
  onAccent: { color: ON_ACCENT },
  note: { textAlign: 'center' },
});
