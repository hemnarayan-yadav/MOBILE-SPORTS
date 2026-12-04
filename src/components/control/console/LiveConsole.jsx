// KhelScore Control's live console: the approved portrait board, run on the
// local-first session the web console uses (store/liveStore.js). Every tap is
// applied to the match on this phone at once, through the ported engine, and
// sent behind it; the screen never waits on the network.
//
// This is the screen around the board: the account, the match's reads, the
// socket, another device's writes and the refusals the scorer must hear about.
// It subscribes to only the few facts about the session it acts on, so a tap —
// which changes the board and nothing here — never re-renders it. The board
// (ConsoleBoard.jsx) is where the taps land.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { liveApi, matchesApi } from '../../../api/matches.api.js';
import { qk } from '../../../api/queryKeys.js';
import { useMatchSocket } from '../../../hooks/useMatchSocket.js';
import { haptics } from '../../../lib/haptics.js';
import { isOffline } from '../../../lib/liveSession.js';
import { matchDirectory } from '../../../sports/kabaddi/commentary.js';
import { AUTH_STATUS, useAuthStore } from '../../../store/authStore.js';
import { holdLiveSession, liveSessionFor } from '../../../store/liveStore.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import ConsoleBoard from './ConsoleBoard.jsx';
import PreMatch from './PreMatch.jsx';
import { CONSOLE_COLORS, MAX_FONT_SCALE } from './consoleStyles.js';

// How long another device's write is let settle before the console reads the
// match again, and how long a refusal stays on screen.
const RESYNC_DEBOUNCE_MS = 400;
const NOTICE_MS = 3500;

// One fact about the session, re-rendering only when that fact changes.
// `select` must return a primitive or a reference the session keeps stable.
function useSessionFact(session, select) {
  const read = useCallback(() => select(session.getSnapshot()), [session, select]);
  return useSyncExternalStore(session.subscribe, read);
}

const selectOwnership = (snapshot) => snapshot.ownership;
const selectReady = (snapshot) => Boolean(snapshot.state && snapshot.setup);
const selectVersion = (snapshot) => snapshot.version;
const selectRejection = (snapshot) => snapshot.rejection;
const selectSavedDirectory = (snapshot) => snapshot.directory;

function Message({ children }) {
  return (
    <SafeAreaView style={styles.screen}>
      {children ? (
        <View style={styles.message}>
          <Text style={styles.messageText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {children}
          </Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

export default function LiveConsole({ matchId }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const authStatus = useAuthStore((state) => state.status);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const session = useMemo(() => liveSessionFor(matchId, userId), [matchId, userId]);
  const ownership = useSessionFact(session, selectOwnership);
  const ready = useSessionFact(session, selectReady);
  const version = useSessionFact(session, selectVersion);
  const rejection = useSessionFact(session, selectRejection);
  const savedDirectory = useSessionFact(session, selectSavedDirectory);
  const [notice, setNotice] = useState(null);
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(null);
  const exit = useCallback(
    () => (router.canGoBack() ? router.back() : router.replace('/')),
    [router],
  );

  useMatchSocket(matchId);
  useEffect(() => holdLiveSession(matchId, userId), [matchId, userId]);

  const signedIn = authStatus === AUTH_STATUS.AUTHENTICATED && Boolean(userId);
  const control = useQuery({
    queryKey: qk.matches.control(matchId),
    queryFn: () => liveApi.control(matchId),
    enabled: signedIn,
    // A cached view is stale by definition — the match has moved on — and one
    // older than what the session has confirmed is ignored by it anyway.
    staleTime: 0,
    refetchOnMount: 'always',
  });
  // Kept fresh by the socket; read only to notice a version this console has
  // not seen (another device scoring the same match).
  const detail = useQuery({
    queryKey: qk.matches.detail(matchId),
    queryFn: () => matchesApi.get(matchId),
    enabled: signedIn,
  });

  useEffect(() => {
    if (control.data) session.receive(control.data);
  }, [control.data, session]);

  const serverVersion = detail.data?.live?.version ?? 0;
  useEffect(() => {
    if (!version || serverVersion <= version) return undefined;
    const timer = setTimeout(() => {
      queryClient.invalidateQueries({ queryKey: qk.matches.control(matchId) });
    }, RESYNC_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [serverVersion, version, matchId, queryClient]);

  // A refusal is the one thing the scorer must be told: the tap, and anything
  // queued behind it, did not happen.
  useEffect(() => {
    if (!rejection) return;
    haptics.reject();
    setNotice(apiErrorText(t, rejection));
    session.clearRejection();
  }, [rejection, session, t]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // Names, shirts and team codes come from the server's view, or from what the
  // phone saved with the last confirmed state.
  const match = control.data ?? savedDirectory;
  const directory = useMemo(() => matchDirectory(match), [match]);

  if (authStatus === AUTH_STATUS.UNKNOWN || ownership === 'pending') return <Message />;
  if (!signedIn) return <Message>{t('app.control.console.signIn')}</Message>;
  // A connection problem lets the phone's own copy stand in; an answer the
  // scorer must see (not allowed, no such match) does not.
  if (control.isError && !isOffline(control.error)) {
    return <Message>{apiErrorText(t, control.error)}</Message>;
  }
  if (!ready) {
    if (control.isLoading) return <Message />;
    // Before the kick-off there is no state to replay: the match is set up and
    // started here, and the control view is read again afterwards.
    if (control.data?.status === 'upcoming') {
      return (
        <PreMatch
          matchId={matchId}
          match={control.data}
          starting={starting}
          error={startError}
          onSetup={() => router.push(`/match/${matchId}/setup`)}
          onExit={exit}
          onStart={async () => {
            setStarting(true);
            setStartError(null);
            try {
              await liveApi.start(matchId);
              await queryClient.invalidateQueries({ queryKey: qk.matches.control(matchId) });
            } catch (error) {
              setStartError(apiErrorText(t, error));
            } finally {
              setStarting(false);
            }
          }}
        />
      );
    }
    return <Message>{t('app.control.console.notLive')}</Message>;
  }
  return (
    <ConsoleBoard
      session={session}
      matchId={matchId}
      directory={directory}
      notice={notice}
      onNotice={setNotice}
      onExit={exit}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CONSOLE_COLORS.paper },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  messageText: { fontSize: 16, lineHeight: 22, color: CONSOLE_COLORS.ink, textAlign: 'center' },
});
