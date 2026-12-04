import { useLocalSearchParams } from 'expo-router';
import NewTeamScreen from '../../../components/control/team/NewTeamScreen.jsx';

export default function NewTeamRoute() {
  const { id } = useLocalSearchParams();
  return <NewTeamScreen tournamentId={String(id)} />;
}
