// One match's live console. The screen stays awake for as long as it is open:
// a scorer's phone going dark mid-raid is a raid lost.
import { useKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams } from 'expo-router';
import LiveConsole from '../../../components/control/console/LiveConsole.jsx';

export default function MatchConsoleScreen() {
  const { id } = useLocalSearchParams();
  useKeepAwake();
  return <LiveConsole matchId={String(id)} />;
}
