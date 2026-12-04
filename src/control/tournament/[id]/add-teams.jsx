import { useLocalSearchParams } from 'expo-router';
import AddTeamsScreen from '../../../components/control/tournament/AddTeamsScreen.jsx';

export default function AddTeamsRoute() {
  const { id } = useLocalSearchParams();
  return <AddTeamsScreen tournamentId={String(id)} />;
}
