// The scoring board itself — the part of the live console every tap lands on.
//
// It is kept apart from the screen around it (LiveConsole.jsx) so a tap renders
// as little as possible: the board subscribes to the session on its own, owns
// the raid being marked, and builds the model the rows are drawn from. The
// queries, the socket and the account live a level up and never re-render for
// a tap. Within the board:
//   - the model (consoleModel.js) is rebuilt only when the match or the marks
//     change, and every part that did not change keeps its identity, so its
//     memoized component does not render at all;
//   - the handlers are made once and read the latest state from a ref;
//   - nothing re-renders for time: the clocks tick in their own leaves;
//   - the buzz under the thumb is fire and forget (lib/haptics.js).
//
// Before a raid is recorded it is only this board's draft (consoleDraft.js):
// the raider tap sends `start_raid`, the touches, the tackle and the bonus stay
// here until the big button sends them as one `raid` action.
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { liveApi } from '../../../api/matches.api.js';
import { haptics } from '../../../lib/haptics.js';
import { liveActions, switchRaider } from '../../../lib/liveActions.js';
import { isOffline } from '../../../lib/liveSession.js';
import { serverNow } from '../../../lib/serverClock.js';
import { loadLiveDraft, saveLiveDraft } from '../../../store/liveStore.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import {
  draftFromRecord,
  draftReducer,
  draftRecord,
  emptyDraft,
  isEmptyRaid,
  isStopped,
  raidPayload,
  raidSecondsSpent,
  sanitizeDraft,
} from '../../live/console/consoleDraft.js';
import ChipSection from './ChipSection.jsx';
import ConsoleFooter from './ConsoleFooter.jsx';
import ConsoleHeader from './ConsoleHeader.jsx';
import { buildConsoleModel, cachedTranslator, chipLabels, shareUnchanged } from './consoleModel.js';
import { CONSOLE_COLORS, FILL, MAX_FONT_SCALE } from './consoleStyles.js';
import MatStatus from './MatStatus.jsx';
import MoreSheet from './MoreSheet.jsx';
import { buildMoreModel } from './moreModel.js';
import RaidBar from './RaidBar.jsx';

// How long a run of taps is let settle before the marked raid is written to
// the phone.
const DRAFT_SAVE_DEBOUNCE_MS = 300;

// The phase step each More-sheet key takes.
const PHASE_ACTIONS = Object.freeze({
  endHalf: () => liveActions.halfTime(),
  startSecondHalf: () => liveActions.secondHalf(),
  endMatch: () => liveActions.endMatch(),
});

// The draft's own reducer, plus the one thing the console adds: a mark stops
// the raid clock where it stands if it is still running, in the same step, so
// the duration is the raid's own whether the seconds were tapped first or not.
function consoleReducer(draft, action) {
  if (action.type !== 'mark') return draftReducer(draft, action);
  const stopped = isStopped(draft)
    ? draft
    : draftReducer(draft, { type: 'stopClock', durationSeconds: action.seconds });
  return draftReducer(stopped, action.mark);
}

function ConsoleBoard({ session, matchId, directory, notice, onNotice, onExit }) {
  const { t: translate } = useTranslation();
  const t = useMemo(() => cachedTranslator(translate), [translate]);
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const [draft, dispatchDraft] = useReducer(consoleReducer, emptyDraft);
  const [moreOpen, setMoreOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { state, setup, actions } = snapshot;
  const rules = setup.rules;

  // The marks belong to one raid — its number and its raider. When the raid on
  // the mat changes under them, they go; the saved marks are read back once,
  // onto the raid they were made for.
  const currentRaid = state.currentRaid ?? null;
  const raidMarked = currentRaid ? `${currentRaid.raidNumber}:${currentRaid.raider}` : null;
  const draftRaid = useRef(raidMarked);
  const draftRestored = useRef(false);
  useEffect(() => {
    if (draftRaid.current === raidMarked) return;
    draftRaid.current = raidMarked;
    dispatchDraft({ type: 'reset' });
  }, [raidMarked]);
  useEffect(() => {
    if (draftRestored.current || !currentRaid) return;
    draftRestored.current = true;
    const saved = draftFromRecord(loadLiveDraft(matchId), currentRaid);
    if (saved) dispatchDraft({ type: 'restore', draft: saved });
    else saveLiveDraft(matchId, null);
  }, [currentRaid, matchId]);
  useEffect(() => {
    const timer = setTimeout(
      () => saveLiveDraft(matchId, draftRecord(draft, currentRaid)),
      DRAFT_SAVE_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [draft, currentRaid, matchId]);

  const labels = useMemo(() => chipLabels(setup, directory), [setup, directory]);
  // What the board showed last, so an unchanged part keeps its identity and its
  // component does not render (shareUnchanged).
  const previousModel = useRef(null);
  const model = useMemo(() => {
    const next = buildConsoleModel({ state, rules, draft, directory, labels, actions, t });
    const shared = shareUnchanged(previousModel.current, next);
    previousModel.current = shared;
    return shared;
  }, [state, rules, draft, directory, labels, actions, t]);

  // The latest of everything a handler needs, so the handlers themselves are
  // made once and never re-render a chip by changing identity.
  const latest = useRef({});
  latest.current = {
    state,
    rules,
    draft,
    model,
    session,
    setup,
    matchId,
    t,
    pending: snapshot.pending,
  };
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const onNoticeRef = useRef(onNotice);
  onNoticeRef.current = onNotice;

  const handlers = useMemo(() => {
    const run = (descriptor) => latest.current.session.dispatch(descriptor);
    const raidSecondsNow = () => {
      const { state: now, rules: r } = latest.current;
      return raidSecondsSpent(now.currentRaid, r.raidClockSeconds, serverNow());
    };
    const raidAction = (payload) =>
      latest.current.model.inTieBreaker
        ? liveActions.tieBreakRaid(payload)
        : liveActions.raid(payload);
    // Leaving is deliberate: what is still queued goes on sending while the
    // app is open, but the scorer is asked before leaving it unsent.
    const exit = () => {
      setMoreOpen(false);
      if (latest.current.pending > 0) setLeaving(true);
      else onExitRef.current();
    };
    const mark = (markAction) => {
      if (!latest.current.state.currentRaid) {
        haptics.reject();
        return;
      }
      haptics.tap();
      dispatchDraft({ type: 'mark', seconds: raidSecondsNow(), mark: markAction });
    };

    return {
      pickRaider(playerId) {
        const { state: now, model: view } = latest.current;
        if (!view.raidOpen) {
          haptics.reject();
          return;
        }
        haptics.tap();
        const raid = now.currentRaid;
        // The selected raider tapped again takes the raid back; another raider
        // is a switch — the raid taken back and the new raider sent in.
        if (raid?.raider === playerId) {
          run(liveActions.cancelRaid());
          dispatchDraft({ type: 'reset' });
          return;
        }
        if (raid) {
          for (const descriptor of switchRaider(playerId)) run(descriptor);
          dispatchDraft({ type: 'reset' });
          return;
        }
        run(liveActions.startRaid(playerId));
      },
      touch: (playerId) => mark({ type: 'toggleTouch', playerId }),
      tackle: (playerId) => mark({ type: 'toggleTackle', playerId }),
      bonus: () => mark({ type: 'toggleBonus' }),
      seconds() {
        const { state: now, draft: marks } = latest.current;
        if (!now.currentRaid) return;
        haptics.tap();
        if (isStopped(marks)) dispatchDraft({ type: 'resumeClock' });
        else dispatchDraft({ type: 'stopClock', durationSeconds: raidSecondsNow() });
      },
      record() {
        const { state: now, draft: marks, model: view } = latest.current;
        const raid = now.currentRaid;
        if (!raid) return;
        const payload = isEmptyRaid(marks)
          ? { raiderId: raid.raider, durationSeconds: marks.durationSeconds ?? raidSecondsNow() }
          : raidPayload(sanitizeDraft(marks, view.defendersOnCourt), raid.raider);
        if (run(raidAction(payload))?.accepted) {
          haptics.confirm();
          dispatchDraft({ type: 'reset' });
        }
      },
      undo() {
        if (run(liveActions.undo())?.accepted) haptics.confirm();
      },
      clock() {
        const { state: now, model: view } = latest.current;
        if (!view.inPlay) return;
        haptics.tap();
        run(now.clock.running ? liveActions.pauseClock() : liveActions.startClock());
      },
      retry: () => latest.current.session.retryNow(),
      nextRaid(side) {
        haptics.tap();
        run(liveActions.nextRaid(side));
      },
      openMore() {
        haptics.tap();
        setMoreOpen(true);
      },
      closeMore: () => setMoreOpen(false),
      exit,
      stay: () => setLeaving(false),
      leave() {
        setLeaving(false);
        onExitRef.current();
      },
      // Everything the More sheet does.
      more(kind, payload = {}) {
        const { state: now, setup: kickOff, draft: marks } = latest.current;
        const settled = (descriptor) => {
          const result = run(descriptor);
          if (result?.accepted) haptics.confirm();
          return Boolean(result?.accepted);
        };
        const event = (body) => settled(liveActions.event(body));
        setMoreOpen(false);
        switch (kind) {
          case 'technical':
            event({ type: 'technical_point', team: payload.side });
            return;
          case 'timeout':
            event({ type: 'timeout', team: payload.side });
            return;
          case 'injury':
            event({ type: 'injury', team: payload.side, playerId: payload.playerId });
            return;
          case 'selfOut': {
            const raid = now.currentRaid;
            // The raider walking out is the raid's own outcome; anybody else is
            // an event, and leaves the raid on the mat as it was.
            if (raid && raid.team === payload.side && raid.raider === payload.playerId) {
              const durationSeconds = marks.durationSeconds ?? raidSecondsNow();
              if (
                settled(raidAction({ raiderId: raid.raider, raiderSelfOut: true, durationSeconds }))
              ) {
                dispatchDraft({ type: 'reset' });
              }
              return;
            }
            event({ type: 'self_out', team: payload.side, playerId: payload.playerId });
            dispatchDraft({ type: 'dropPlayer', playerId: payload.playerId });
            return;
          }
          case 'substitution':
            event({
              type: 'substitution',
              team: payload.side,
              playerOutId: payload.off,
              playerInId: payload.on,
            });
            dispatchDraft({ type: 'dropPlayer', playerId: payload.off });
            return;
          case 'phase': {
            const key = latest.current.moreModel?.phase?.key;
            if (key && settled(PHASE_ACTIONS[key]())) dispatchDraft({ type: 'reset' });
            return;
          }
          case 'time':
            settled(liveActions.extendHalf(payload.seconds));
            return;
          case 'lastRaid':
            settled(liveActions.lastRaid());
            return;
          case 'tieBreak':
            settled(liveActions.startTieBreaker());
            return;
          case 'cancelRaid':
            if (settled(liveActions.cancelRaid())) dispatchDraft({ type: 'reset' });
            return;
          case 'undoLastRaid':
            if (settled(liveActions.undoLastRaid())) dispatchDraft({ type: 'reset' });
            return;
          case 'forcedEnd':
            settled(
              liveActions.endMatch({
                forced: true,
                winner: payload.winner,
                winnerTeamId: kickOff.teams[payload.winner].teamId,
              }),
            );
            return;
          case 'sound':
            haptics.tap();
            // Best effort, never queued: a cue is an instant, and one played a
            // minute late would be worse than none. Only a refusal is worth saying.
            liveApi.sound(latest.current.matchId, payload.sound).catch((error) => {
              if (!isOffline(error) && error?.status !== 429) {
                onNoticeRef.current(apiErrorText(latest.current.t, error));
              }
            });
            return;
          case 'exit':
            exit();
            return;
          default:
        }
      },
    };
  }, []);

  // Built only while the sheet is open: the board never pays for it otherwise.
  const moreModel = useMemo(
    () => (moreOpen ? buildMoreModel({ state, rules, now: serverNow(), t }) : null),
    [moreOpen, state, rules, t],
  );
  latest.current.moreModel = moreModel;

  // Android's back closes the sheet or the question first, and asks before
  // leaving work unsent.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (moreOpen) {
        setMoreOpen(false);
        return true;
      }
      if (leaving) {
        setLeaving(false);
        return true;
      }
      if (latest.current.pending > 0) {
        setLeaving(true);
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [moreOpen, leaving]);

  const secondsLabel = useCallback((count) => t('app.control.console.seconds', { count }), [t]);
  const footerLabels = useMemo(
    () => ({
      undo: t('console.undo'),
      more: t('app.control.console.more'),
      bonus: t('console.bonus'),
    }),
    [t],
  );

  // Said only when it matters: an ordinary send takes a moment and would make
  // the line flicker on every tap, so the count shows while the queue is held
  // by the network, not while it is simply on its way.
  const { pending, waiting, blocked, fromStorage } = snapshot;
  const sync = useMemo(() => {
    if (blocked) return { stopped: true, text: t('console.syncStopped', { code: blocked.code }) };
    if (waiting && pending > 0) {
      return { stopped: false, text: t('console.pendingCount', { count: pending }) };
    }
    if (fromStorage) return { stopped: false, text: t('console.restoredLocal') };
    return null;
  }, [blocked, waiting, pending, fromStorage, t]);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <ConsoleHeader
        {...model.header}
        onClockPress={model.inPlay ? handlers.clock : undefined}
        onTeamPress={handlers.nextRaid}
        tapSideLabel={t('console.tapToRaid')}
      />
      <RaidBar
        {...model.raidBar}
        onSecondsPress={handlers.seconds}
        secondsLabel={secondsLabel}
        secondsA11y={t(
          isStopped(draft)
            ? 'app.control.console.runRaidClock'
            : 'app.control.console.stopRaidClock',
        )}
      />
      <MatStatus
        lines={model.matLines}
        sync={sync}
        onRetry={handlers.retry}
        retryLabel={t('console.retry')}
      />
      <View style={styles.main}>
        <ChipSection row="raid" {...model.sections.raid} onPick={handlers.pickRaider} />
        <ChipSection row="touch" {...model.sections.touch} onPick={handlers.touch} />
        <ChipSection row="tackle" {...model.sections.tackle} onPick={handlers.tackle} />
      </View>
      <View>
        {/* Over the bottom of the chips, so nothing moves when it appears. */}
        {notice ? (
          <View style={styles.notice} pointerEvents="none">
            <Text style={styles.noticeText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {notice}
            </Text>
          </View>
        ) : null}
        <ConsoleFooter
          canUndo={model.canUndo}
          onUndo={handlers.undo}
          onMore={handlers.openMore}
          bonus={model.bonus}
          onBonus={handlers.bonus}
          primary={model.primary}
          onPrimary={handlers.record}
          labels={footerLabels}
        />
      </View>
      {moreModel ? (
        <MoreSheet
          more={moreModel}
          teams={state.teams}
          codes={{ A: directory.teamShort('A'), B: directory.teamShort('B') }}
          defaultSide={model.raidingSide}
          directory={directory}
          onAction={handlers.more}
          onClose={handlers.closeMore}
        />
      ) : null}
      {leaving ? (
        <View style={styles.leaving}>
          <Text style={styles.leavingTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {t('console.exitTitle')}
          </Text>
          <Text style={styles.leavingText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {t('app.control.console.exitPending', { count: snapshot.pending })}
          </Text>
          <Pressable onPress={handlers.leave} accessibilityRole="button" style={styles.leaveButton}>
            <Text style={styles.leaveLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {t('console.exitConfirm')}
            </Text>
          </Pressable>
          <Pressable onPress={handlers.stay} accessibilityRole="button" style={styles.stayButton}>
            <Text style={styles.stayLabel} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {t('common.cancel')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

// The screen around it re-renders for its own reasons (a query settling, the
// socket reconnecting); the board answers only to its props and the session.
export default memo(ConsoleBoard);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CONSOLE_COLORS.paper },
  main: { flex: 1, minHeight: 0, gap: 2, paddingTop: 2 },
  notice: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '100%',
    zIndex: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: CONSOLE_COLORS.danger,
  },
  noticeText: { fontSize: 14, fontWeight: '700', color: CONSOLE_COLORS.paper },
  leaving: {
    ...FILL,
    zIndex: 3,
    backgroundColor: CONSOLE_COLORS.paper,
    // Centred, so well clear of the status bar without reading the insets.
    padding: 24,
    justifyContent: 'center',
    gap: 12,
  },
  leavingTitle: { fontSize: 20, fontWeight: '800', color: CONSOLE_COLORS.ink },
  leavingText: { fontSize: 15, lineHeight: 21, color: CONSOLE_COLORS.ink },
  leaveButton: {
    height: 56,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: CONSOLE_COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaveLabel: { fontSize: 16, fontWeight: '800', color: CONSOLE_COLORS.danger },
  stayButton: {
    height: 56,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: CONSOLE_COLORS.ink,
    backgroundColor: CONSOLE_COLORS.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stayLabel: { fontSize: 16, fontWeight: '800', color: CONSOLE_COLORS.paper },
});
