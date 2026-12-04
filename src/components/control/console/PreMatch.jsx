// Before the kick-off: what the match is still waiting for — the toss and both
// starting sevens — the lengths it will be played to (which can still be
// changed here, as can calling the match off), the way to set it up, and
// Start, out of reach until the match is ready. Everything here is in the
// control view the console already reads (the web console's pre-match screen,
// frontend/src/pages/control/LiveConsole.jsx `PreMatch`).
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { minutesOf, preMatchChecks } from '../../live/console/preMatch.js';
import UpcomingMatchActions from '../match/UpcomingMatchActions.jsx';
import { CONSOLE_COLORS, MAX_FONT_SCALE, RIPPLE, RIPPLE_ON_DARK } from './consoleStyles.js';

export default function PreMatch({ matchId, match, starting, error, onStart, onSetup, onExit }) {
  const { t } = useTranslation();
  const checks = preMatchChecks(match);
  const ready = checks.every(([, ok]) => ok);
  const rules = match?.rules;
  const names = { teamA: match?.teamA?.name, teamB: match?.teamB?.name };
  const canStart = ready && !starting;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.teams} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {`${names.teamA ?? ''} ${t('match.vs')} ${names.teamB ?? ''}`}
        </Text>
        <Text style={styles.title} maxFontSizeMultiplier={MAX_FONT_SCALE}>
          {t('console.preMatchTitle')}
        </Text>
        {checks.map(([key, ok]) => (
          <View key={key} style={styles.check}>
            <Text style={ok ? styles.tick : styles.cross} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {ok ? '✓' : '○'}
            </Text>
            <Text style={styles.checkText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {t(`console.preMatchCheck.${key}`, names)}
            </Text>
          </View>
        ))}
        {rules ? (
          <Text style={styles.rules} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {t('console.preMatchRules', {
              first: minutesOf(rules.firstHalfDurationSeconds ?? rules.halfDurationSeconds),
              second: minutesOf(rules.secondHalfDurationSeconds ?? rules.halfDurationSeconds),
              raid: rules.raidClockSeconds,
            })}
          </Text>
        ) : null}
        <UpcomingMatchActions matchId={matchId} match={match} onCancelled={onExit} />
        {error ? (
          <Text style={styles.error} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {error}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.actions}>
        <Pressable
          onPress={onSetup}
          android_ripple={RIPPLE}
          accessibilityRole="button"
          style={styles.secondary}
        >
          <Text style={styles.secondaryLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {t('match.editSetup')}
          </Text>
        </Pressable>
        <Pressable
          onPress={onStart}
          disabled={!canStart}
          android_ripple={RIPPLE_ON_DARK}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canStart }}
          style={canStart ? styles.primary : styles.primaryDisabled}
        >
          <Text
            style={canStart ? styles.primaryLabel : styles.primaryLabelDisabled}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          >
            {t('console.startMatch')}
          </Text>
        </Pressable>
        <Pressable onPress={onExit} accessibilityRole="button" style={styles.exit}>
          <Text style={styles.exitLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {t('console.exit')}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const button = {
  height: 56,
  borderRadius: 6,
  borderWidth: 2,
  borderStyle: 'solid',
  alignItems: 'center',
  justifyContent: 'center',
  overflow: 'hidden',
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CONSOLE_COLORS.paper },
  content: { padding: 16, gap: 10 },
  teams: { fontSize: 15, fontWeight: '700', color: CONSOLE_COLORS.muted },
  title: { fontSize: 24, fontWeight: '800', color: CONSOLE_COLORS.ink, marginBottom: 6 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tick: { fontSize: 20, fontWeight: '800', color: CONSOLE_COLORS.touch, width: 24 },
  cross: { fontSize: 20, fontWeight: '800', color: CONSOLE_COLORS.idleBorder, width: 24 },
  checkText: { flex: 1, fontSize: 16, color: CONSOLE_COLORS.ink },
  rules: { fontSize: 14, color: CONSOLE_COLORS.muted, marginTop: 6 },
  error: { fontSize: 14, fontWeight: '700', color: CONSOLE_COLORS.danger },
  actions: { padding: 8, gap: 6, borderTopWidth: 2, borderTopColor: CONSOLE_COLORS.ink },
  secondary: { ...button, borderColor: CONSOLE_COLORS.ink, backgroundColor: CONSOLE_COLORS.paper },
  secondaryLabel: { fontSize: 16, fontWeight: '800', color: CONSOLE_COLORS.ink },
  primary: { ...button, borderColor: CONSOLE_COLORS.ink, backgroundColor: CONSOLE_COLORS.raiding },
  primaryDisabled: {
    ...button,
    borderColor: CONSOLE_COLORS.disabledBorder,
    backgroundColor: CONSOLE_COLORS.disabledFill,
  },
  primaryLabel: { fontSize: 17, fontWeight: '800', color: CONSOLE_COLORS.paper },
  primaryLabelDisabled: { fontSize: 17, fontWeight: '800', color: CONSOLE_COLORS.muted },
  exit: { height: 44, alignItems: 'center', justifyContent: 'center' },
  exitLabel: { fontSize: 15, fontWeight: '700', color: CONSOLE_COLORS.muted },
});
