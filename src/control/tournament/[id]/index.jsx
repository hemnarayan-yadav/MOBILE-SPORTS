import { useLocalSearchParams } from 'expo-router';
import TournamentScreen from '../../../components/control/tournament/TournamentScreen.jsx';

export default function TournamentRoute() {
  const { id } = useLocalSearchParams();
  return <TournamentScreen tournamentId={String(id)} />;
}
