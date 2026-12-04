// A match's toss and lineups, before it starts.
import { useLocalSearchParams } from 'expo-router';
import MatchSetupScreen from '../../../components/control/setup/MatchSetupScreen.jsx';

export default function MatchSetupRoute() {
  const { id } = useLocalSearchParams();
  return <MatchSetupScreen matchId={String(id)} />;
}
