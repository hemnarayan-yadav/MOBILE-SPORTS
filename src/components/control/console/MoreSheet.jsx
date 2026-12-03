// The console's More sheet (the approved design's "More" overlay): the team
// actions, the match clock, the raid's take-backs and cues, and the end of the
// match. Everything off the raid's own path lives here, so the board keeps its
// space for the three rows of chips.
//
// It is mounted only while open, and what it offers comes from moreModel.js —
// the same conditions the engine enforces. A step that names a player opens a
// picker in place; a step nobody wants by a stray tap asks first.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CONSOLE_COLORS, FILL, MAX_FONT_SCALE, RIPPLE } from './consoleStyles.js';
import { TIME_STEP_SECONDS } from './moreModel.js';

const TONES = Object.freeze({
  plain: { borderColor: CONSOLE_COLORS.idleBorder, backgroundColor: CONSOLE_COLORS.paper },
  warm: { borderColor: CONSOLE_COLORS.raiding, backgroundColor: '#FFE3CF' },
  alarm: { borderColor: CONSOLE_COLORS.danger, backgroundColor: CONSOLE_COLORS.tackleSection },
  stop: { borderColor: CONSOLE_COLORS.danger, backgroundColor: CONSOLE_COLORS.paper },
});

function SheetButton({ label, sub, tone = 'plain', disabled = false, onPress, style }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      android_ripple={RIPPLE}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={[styles.button, TONES[tone], disabled && styles.disabled, style]}
    >
      <Text
        style={[styles.buttonLabel, tone === 'stop' && styles.stopLabel]}
        numberOfLines={2}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
      >
        {label}
      </Text>
      {sub ? (
        <Text style={styles.buttonSub} numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}

function Heading({ children }) {
  return (
    <Text style={styles.heading} maxFontSizeMultiplier={MAX_FONT_SCALE}>
      {children}
    </Text>
  );
}

const Pair = ({ children }) => <View style={styles.pair}>{children}</View>;

// One team's players to pick from, shirt and name.
function Picker({ title, players, directory, onPick, onBack, backLabel }) {
  return (
    <>
      <Heading>{title}</Heading>
      <View style={styles.grid}>
        {players.map((id) => (
          <SheetButton
            key={id}
            label={String(directory.jersey(id) ?? '–')}
            sub={directory.playerName(id)}
            onPress={() => onPick(id)}
            style={styles.gridItem}
          />
        ))}
      </View>
      <SheetButton label={backLabel} onPress={onBack} />
    </>
  );
}

// A question in place of the sheet: what is about to happen, and the answers.
function Question({ title, message, answers }) {
  return (
    <>
      <Heading>{title}</Heading>
      {message ? (
        <Text style={styles.message} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {message}
        </Text>
      ) : null}
      {answers.map((answer) => (
        <SheetButton key={answer.label} {...answer} />
      ))}
    </>
  );
}

/**
 * @param {object} props
 * @param {object} props.more `buildMoreModel(...)`.
 * @param {object} props.teams The engine's two teams (onCourt, bench).
 * @param {object} props.codes Each side's short code.
 * @param {string} props.defaultSide The side the team actions open on.
 * @param {object} props.directory `matchDirectory(match)`.
 * @param {(kind: string, payload?: object) => void} props.onAction
 * @param {() => void} props.onClose
 */
export default function MoreSheet({
  more,
  teams,
  codes,
  defaultSide,
  directory,
  onAction,
  onClose,
}) {
  const { t } = useTranslation();
  // A layer over the console ignores its safe-area padding, so it keeps clear
  // of the status bar and the gesture bar itself.
  const insets = useSafeAreaInsets();
  const [side, setSide] = useState(defaultSide);
  // A pick in progress — { type: 'selfOut'|'injury'|'subOff'|'subOn', off? } —
  // or a question being asked: { type: 'phase'|'forced'|'tieBreak', ... }.
  const [step, setStep] = useState(null);
  const team = more.teams[side];
  const act = (kind, payload) => {
    setStep(null);
    onAction(kind, payload);
  };
  const back = () => setStep(null);
  const cancel = { label: t('common.cancel'), onPress: back };

  let body;
  if (step?.type === 'selfOut' || step?.type === 'injury' || step?.type === 'subOff') {
    const titles = {
      selfOut: 'console.pickOut',
      injury: 'console.pickInjured',
      subOff: 'console.pickSubOff',
    };
    body = (
      <Picker
        title={`${codes[side]} · ${t(titles[step.type])}`}
        players={teams[side].onCourt}
        directory={directory}
        backLabel={t('common.back')}
        onBack={back}
        onPick={(playerId) =>
          step.type === 'subOff'
            ? setStep({ type: 'subOn', off: playerId })
            : act(step.type, { side, playerId })
        }
      />
    );
  } else if (step?.type === 'subOn') {
    body = (
      <Picker
        title={`${codes[side]} · ${t('console.bench')} · ${t('console.pickBench')}`}
        players={teams[side].bench}
        directory={directory}
        backLabel={t('common.back')}
        onBack={back}
        onPick={(playerId) => act('substitution', { side, off: step.off, on: playerId })}
      />
    );
  } else if (step?.type === 'phase') {
    const { key } = more.phase;
    body = more.endsLevel ? (
      <Question
        title={more.phase.label}
        message={t('console.endMatchLevelHint')}
        answers={[
          { label: t('console.startTieBreaker'), tone: 'warm', onPress: () => act('tieBreak') },
          { label: t('console.endMatchTied'), tone: 'stop', onPress: () => act('phase') },
          cancel,
        ]}
      />
    ) : (
      <Question
        title={more.phase.label}
        message={t(`console.confirmPhase.${key}`)}
        answers={[
          {
            label: more.phase.label,
            tone: key === 'endMatch' ? 'stop' : 'warm',
            onPress: () => act('phase'),
          },
          cancel,
        ]}
      />
    );
  } else if (step?.type === 'tieBreak') {
    body = (
      <Question
        title={t('console.startTieBreaker')}
        message={t('console.startTieBreakerHint')}
        answers={[
          {
            label: t('console.startTieBreakerConfirm'),
            tone: 'warm',
            onPress: () => act('tieBreak'),
          },
          cancel,
        ]}
      />
    );
  } else if (step?.type === 'forced') {
    body = (
      <Question
        title={t('console.endMatchForced')}
        message={`${t('console.endMatchForcedHint')}\n\n${t('console.pickWinner')}`}
        answers={[
          ...['A', 'B'].map((winner) => ({
            label: `${t('console.endMatchConfirm')} · ${directory.teamName(winner)}`,
            tone: 'stop',
            onPress: () => act('forcedEnd', { winner }),
          })),
          cancel,
        ]}
      />
    );
  } else {
    body = (
      <>
        <Heading>{t('app.control.console.teamActions')}</Heading>
        <Pair>
          {['A', 'B'].map((key) => (
            <Pressable
              key={key}
              onPress={() => setSide(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: side === key }}
              style={[styles.segment, side === key && styles.segmentOn]}
            >
              <Text
                style={[styles.segmentLabel, side === key && styles.segmentLabelOn]}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              >
                {codes[key]}
              </Text>
            </Pressable>
          ))}
        </Pair>
        <View style={styles.grid}>
          <SheetButton
            style={styles.gridHalf}
            label={t('console.technicalPoint')}
            disabled={!team.technical}
            onPress={() => act('technical', { side })}
          />
          <SheetButton
            style={styles.gridHalf}
            label={t('console.selfOut')}
            sub={t('console.selfOutAny')}
            disabled={!team.selfOut}
            onPress={() => setStep({ type: 'selfOut' })}
          />
          <SheetButton
            style={styles.gridHalf}
            label={t('console.timeout')}
            sub={team.timeoutNote}
            disabled={!team.timeout}
            onPress={() => act('timeout', { side })}
          />
          <SheetButton
            style={styles.gridHalf}
            label={t('console.substitution')}
            disabled={!team.substitution}
            onPress={() => setStep({ type: 'subOff' })}
          />
          <SheetButton
            style={styles.gridHalf}
            label={t('console.injury')}
            disabled={!team.injury}
            onPress={() => setStep({ type: 'injury' })}
          />
        </View>

        <Heading>{t('app.control.console.matchClock')}</Heading>
        {more.phase ? (
          <SheetButton
            label={more.phase.label}
            tone="warm"
            disabled={!more.phase.enabled}
            onPress={() => setStep({ type: 'phase' })}
          />
        ) : null}
        {more.lastRaid ? (
          <SheetButton label={t('console.lastRaid')} tone="warm" onPress={() => act('lastRaid')} />
        ) : null}
        {more.tieBreak ? (
          <SheetButton
            label={t('console.startTieBreaker')}
            tone="warm"
            onPress={() => setStep({ type: 'tieBreak' })}
          />
        ) : null}
        <Pair>
          <SheetButton
            style={styles.flex}
            label={`${t('console.addTime')} ${t('console.addSeconds', { count: TIME_STEP_SECONDS })}`}
            disabled={!more.time}
            onPress={() => act('time', { seconds: TIME_STEP_SECONDS })}
          />
          <SheetButton
            style={styles.flex}
            label={`${t('console.cutTime')} ${t('console.cutSeconds', { count: TIME_STEP_SECONDS })}`}
            disabled={!more.time}
            onPress={() => act('time', { seconds: -TIME_STEP_SECONDS })}
          />
        </Pair>

        <Heading>{t('app.control.console.raidSection')}</Heading>
        <View style={styles.grid}>
          <SheetButton
            style={styles.gridHalf}
            label={t('console.cancelRaid')}
            disabled={!more.cancelRaid}
            onPress={() => act('cancelRaid')}
          />
          <SheetButton
            style={styles.gridHalf}
            label={t('console.undoLastRaid')}
            disabled={!more.undoLastRaid}
            onPress={() => act('undoLastRaid')}
          />
          <SheetButton
            style={styles.gridHalf}
            label={t('console.siren')}
            tone="alarm"
            onPress={() => act('sound', { sound: 'siren' })}
          />
          <SheetButton
            style={styles.gridHalf}
            label={t('console.doOrDieCue')}
            tone="warm"
            onPress={() => act('sound', { sound: 'do_or_die' })}
          />
        </View>

        <Heading>{t('app.control.console.matchSection')}</Heading>
        <Pair>
          <SheetButton
            style={styles.flex}
            label={t('console.endMatchForced')}
            tone="stop"
            disabled={!more.forcedEnd}
            onPress={() => setStep({ type: 'forced' })}
          />
          <SheetButton
            style={styles.flex}
            label={t('console.exitControl')}
            tone="stop"
            onPress={() => act('exit')}
          />
        </Pair>
      </>
    );
  }

  return (
    <View style={[styles.overlay, { paddingTop: insets.top + 8, paddingBottom: insets.bottom }]}>
      <View style={styles.top}>
        <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {t('app.control.console.more')}
        </Text>
        <Pressable onPress={onClose} accessibilityRole="button" style={styles.close}>
          <Text style={styles.closeLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {t('common.close')}
          </Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>{body}</ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...FILL,
    backgroundColor: CONSOLE_COLORS.paper,
    padding: 8,
    zIndex: 2,
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 20, fontWeight: '800', color: CONSOLE_COLORS.ink },
  close: {
    height: 48,
    paddingHorizontal: 24,
    borderWidth: 2,
    borderColor: CONSOLE_COLORS.ink,
    borderRadius: 6,
    justifyContent: 'center',
  },
  closeLabel: { fontSize: 16, fontWeight: '800', color: CONSOLE_COLORS.ink },
  content: { gap: 4, paddingBottom: 24 },
  heading: {
    fontSize: 12,
    fontWeight: '800',
    color: '#555555',
    marginTop: 8,
    textTransform: 'uppercase',
  },
  message: { fontSize: 15, lineHeight: 21, color: CONSOLE_COLORS.ink, marginVertical: 4 },
  pair: { flexDirection: 'row', gap: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  gridHalf: { width: '49.4%' },
  // Four to a line: four of these and three 4-point gaps stay inside the width.
  gridItem: { width: '23.8%', height: 64 },
  flex: { flex: 1 },
  button: {
    minHeight: 56,
    borderWidth: 2,
    borderStyle: 'solid',
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  disabled: { opacity: 0.4 },
  buttonLabel: { fontSize: 15, fontWeight: '700', color: CONSOLE_COLORS.ink, textAlign: 'center' },
  stopLabel: { color: CONSOLE_COLORS.danger },
  buttonSub: { fontSize: 12, fontWeight: '600', color: '#555555' },
  segment: {
    flex: 1,
    height: 48,
    borderWidth: 2,
    borderColor: CONSOLE_COLORS.ink,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CONSOLE_COLORS.paper,
  },
  segmentOn: { backgroundColor: CONSOLE_COLORS.ink },
  segmentLabel: { fontSize: 16, fontWeight: '800', color: CONSOLE_COLORS.ink },
  segmentLabelOn: { color: CONSOLE_COLORS.paper },
});
