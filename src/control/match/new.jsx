// A new match, in the tournament named by `?tournament=`.
import { useLocalSearchParams } from 'expo-router';
import NewMatchScreen from '../../components/control/match/NewMatchScreen.jsx';

export default function NewMatchRoute() {
  const { tournament } = useLocalSearchParams();
  return <NewMatchScreen tournamentId={String(tournament)} />;
}
