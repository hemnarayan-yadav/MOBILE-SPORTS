// The control console's More sheet: a step that names a player picks him in
// place, a step nobody wants by a stray tap asks first, and each ends in one
// action handed to the board (components/control/console/MoreSheet.jsx).
import { fireEvent, render, screen } from '@testing-library/react-native';
import MoreSheet from '../components/control/console/MoreSheet.jsx';
import { buildMoreModel } from '../components/control/console/moreModel.js';
import i18n from '../i18n/index.js';
import { ACTION_TYPES, applyAction, createInitialState } from '../sports/kabaddi/engine.js';
import { setup } from './helpers/liveServer.js';

const t = i18n.getFixedT('en');
const START = Date.UTC(2026, 9, 12, 10, 0, 0);

const state = applyAction(
  createInitialState(setup),
  { seq: 1, type: ACTION_TYPES.START_CLOCK, payload: {}, at: new Date(START), undone: false },
  setup,
);
const directory = {
  jersey: (id) => id.toUpperCase(),
  playerName: (id) => `Player ${id}`,
  teamName: (side) => (side === 'A' ? 'Raiders' : 'Tigers'),
  teamShort: (side) => (side === 'A' ? 'RAI' : 'TIG'),
};

let onAction;

async function open(rules = setup.rules) {
  onAction = jest.fn();
  await render(
    <MoreSheet
      more={buildMoreModel({ state, rules, now: START + 60_000, t })}
      teams={state.teams}
      codes={{ A: 'RAI', B: 'TIG' }}
      defaultSide="A"
      directory={directory}
      onAction={onAction}
      onClose={jest.fn()}
    />,
  );
}

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

it('picks the player who walked out, on the side chosen', async () => {
  await open();
  await fireEvent.press(screen.getByText('TIG'));
  await fireEvent.press(screen.getByText('Self-out'));
  const player = setup.teams.B.starting[2];
  await fireEvent.press(screen.getByText(`Player ${player}`));
  expect(onAction).toHaveBeenCalledWith('selfOut', { side: 'B', playerId: player });
});

it('takes a substitution off and on, in that order', async () => {
  // Open in play when the match does not hold substitutions to a stoppage.
  await open({ ...setup.rules, officialSubstitutionRule: false });
  await fireEvent.press(screen.getByText('Substitution'));
  const off = setup.teams.A.starting[0];
  const on = setup.teams.A.substitutes[0];
  await fireEvent.press(screen.getByText(`Player ${off}`));
  await fireEvent.press(screen.getByText(`Player ${on}`));
  expect(onAction).toHaveBeenCalledWith('substitution', { side: 'A', off, on });
});

it('asks before ending the half', async () => {
  await open();
  await fireEvent.press(screen.getByText('End first half'));
  expect(onAction).not.toHaveBeenCalled();
  expect(screen.getByText(/The first half ends here/)).toBeTruthy();
  await fireEvent.press(screen.getAllByText('End first half').at(-1));
  expect(onAction).toHaveBeenCalledWith('phase', undefined);
});

it('ends the match for the winner chosen', async () => {
  await open();
  await fireEvent.press(screen.getByText('End match · choose the winner'));
  await fireEvent.press(screen.getByText('End the match · Tigers'));
  expect(onAction).toHaveBeenCalledWith('forcedEnd', { winner: 'B' });
});

it('sends the cues and the time without asking', async () => {
  await open();
  await fireEvent.press(screen.getByText('Siren'));
  await fireEvent.press(screen.getByText('Add time +10s'));
  expect(onAction).toHaveBeenCalledWith('sound', { sound: 'siren' });
  expect(onAction).toHaveBeenCalledWith('time', { seconds: 10 });
});
