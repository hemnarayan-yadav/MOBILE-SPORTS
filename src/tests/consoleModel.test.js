// What the control app's live console shows, from the engine state and the raid
// being marked (components/control/console/consoleModel.js). The states are the
// engine's own: built from a real kick-off setup and real actions, so what the
// console promises is checked against what the engine records.
import {
  buildConsoleModel,
  byJersey,
  chipLabels,
} from '../components/control/console/consoleModel.js';
import { emptyDraft } from '../components/live/console/consoleDraft.js';
import i18n from '../i18n/index.js';
import { matchDirectory } from '../sports/kabaddi/commentary.js';
import { ACTION_TYPES, applyAction, createInitialState } from '../sports/kabaddi/engine.js';
import { setup } from './helpers/liveServer.js';

const t = i18n.getFixedT('en');
const rules = setup.rules;
const START = Date.UTC(2026, 9, 12, 10, 0, 0);

// Shirts 1–12 in an order that is not the lineup's, so sorting is visible.
const SHIRTS = ['7', '3', '12', '1', '05', '22', '9', '4', '10', '2', '8', '11'];
const match = {
  teamA: { id: setup.teams.A.teamId, name: 'Raiders Club', shortName: 'RAI' },
  teamB: { id: setup.teams.B.teamId, name: 'Tigers', shortName: 'TIG' },
  lineups: ['A', 'B'].flatMap((side) =>
    [...setup.teams[side].starting, ...setup.teams[side].substitutes].map((id, index) => ({
      player: { id, name: `${side === 'A' ? 'Arjun' : 'Bala'} ${id.toUpperCase()}` },
      jerseyNumber: SHIRTS[index],
    })),
  ),
};
const directory = matchDirectory(match);
const labels = chipLabels(setup, directory);

let seq = 0;
function act(state, type, payload = {}, secondsIn = seq) {
  seq += 1;
  return applyAction(
    state,
    { seq, type, payload, at: new Date(START + secondsIn * 1000), undone: false },
    setup,
  );
}

const model = (state, draft = emptyDraft, actions = []) =>
  buildConsoleModel({ state, rules, draft, directory, labels, actions, t });

const raiderA = setup.teams.A.starting[0];
const [d1, d2] = setup.teams.B.starting;

function raidOn() {
  seq = 0;
  let state = createInitialState(setup);
  state = act(state, ACTION_TYPES.START_CLOCK);
  return act(state, ACTION_TYPES.START_RAID, { raiderId: raiderA });
}

describe('before a raider is sent in', () => {
  it('offers the raiding side, nothing to record, and no bonus', () => {
    seq = 0;
    const view = model(createInitialState(setup));

    expect(view.raidingSide).toBe('A');
    expect(view.header.teams.A).toMatchObject({ code: 'RAI', score: 0, raiding: true });
    expect(view.header.teams.B.raiding).toBe(false);
    expect(view.primary.kind).toBe('none');
    expect(view.bonus.state).toBe('unavailable');
    expect(view.raidBar.raid).toBeNull();
    expect(view.raidBar.title).toBe('Raid #1 · RAI');
    expect(view.sections.raid.chips).toHaveLength(7);
    expect(view.sections.raid.chips.every((chip) => chip.state === 'idle')).toBe(true);
  });

  it('lays the chips out by shirt number, never by the lineup order', () => {
    const shirts = model(createInitialState(setup)).sections.raid.chips.map((chip) => chip.number);
    expect(shirts).toEqual(['1', '3', '05', '7', '9', '12', '22']);
  });
});

describe('the team each row is not showing', () => {
  it('is kept ready underneath, unmarked, exactly as it will be shown after the swap', () => {
    const draft = { ...emptyDraft, durationSeconds: 6, touched: [d1] };
    const during = model(raidOn(), draft).sections;

    expect([during.raid.side, during.touch.side, during.tackle.side]).toEqual(['A', 'B', 'B']);
    expect(during.raid.standby.map((chip) => chip.id)).toEqual(
      during.touch.chips.map((chip) => chip.id),
    );
    expect(during.raid.standby.every((chip) => chip.state === 'idle')).toBe(true);
    expect(during.touch.standby).toBe(during.tackle.standby);
    expect(during.touch.standby).toEqual(
      during.raid.chips.map((chip) => ({ ...chip, state: 'idle' })),
    );
  });
});

describe('a raid on the mat', () => {
  it('lights the raider, opens the bonus with a full defence, and offers an empty raid', () => {
    const view = model(raidOn());

    expect(view.sections.raid.chips.find((chip) => chip.id === raiderA).state).toBe('on');
    expect(view.bonus.state).toBe('off');
    expect(view.primary).toMatchObject({ kind: 'empty', label: 'Empty raid' });
    expect(view.raidBar.raid).not.toBeNull();
  });

  it('promises the touch points the engine will give', () => {
    const draft = { ...emptyDraft, durationSeconds: 6, touched: [d1, d2], bonus: true };
    const view = model(raidOn(), draft);

    expect(view.primary).toMatchObject({ kind: 'complete', main: 'RAI +3' });
    expect(view.sections.touch.hint).toBe('2 touched');
    expect(view.sections.touch.chips.filter((chip) => chip.state === 'on')).toHaveLength(2);
    expect(view.bonus.state).toBe('on');
  });

  it('promises a tackle to the defence, and a super tackle with three or fewer defenders', () => {
    const draft = { ...emptyDraft, durationSeconds: 4, tackled: [d1] };
    expect(model(raidOn(), draft).primary).toMatchObject({ kind: 'complete', main: 'TIG +1' });

    const short = raidOn();
    const defence = short.teams.B;
    defence.out = defence.onCourt.slice(3);
    defence.onCourt = defence.onCourt.slice(0, 3);
    const view = model(short, draft);
    expect(view.primary.main).toBe('TIG +2');
    expect(view.sections.tackle.hint).toBe('Super +2 · 1 tackled');
    expect(view.bonus).toMatchObject({ state: 'unavailable', sub: 'needs 6+' });
  });

  it('shows a player who is out as out, numbered in the order they come back', () => {
    const state = raidOn();
    const defence = state.teams.B;
    defence.out = [d2];
    defence.onCourt = defence.onCourt.filter((id) => id !== d2);
    const chip = model(state).sections.touch.chips.find((entry) => entry.id === d2);

    expect(chip).toMatchObject({ state: 'out', label: 'Out 1' });
    expect(model(state).matLines.B.text).toBe(`6 on mat · Out: ${directory.jersey(d2)}`);
  });
});

describe('a do-or-die raid', () => {
  it('says so, and says what an empty one costs', () => {
    const state = raidOn();
    state.teams.A.emptyRaidStreak = rules.doOrDieAfterEmptyRaids;
    const view = model(state);

    expect(view.raidBar).toMatchObject({ doOrDie: true, tag: 'Do or die' });
    expect(view.primary).toMatchObject({ kind: 'doOrDie', main: 'Out · TIG +1' });
  });
});

describe('the rest of the screen', () => {
  it('can undo only what is in the log and not already undone', () => {
    const state = raidOn();
    expect(model(state, emptyDraft, []).canUndo).toBe(false);
    expect(model(state, emptyDraft, [{ undone: true }]).canUndo).toBe(false);
    expect(model(state, emptyDraft, [{ undone: true }, { undone: false }]).canUndo).toBe(true);
  });

  it('can undo nothing once the match is over', () => {
    const over = { ...raidOn(), phase: 'full_time', currentRaid: null };
    expect(model(over, emptyDraft, [{ undone: false }]).canUndo).toBe(false);
  });

  it('labels the clock by what a tap will do', () => {
    seq = 0;
    expect(model(createInitialState(setup)).header).toMatchObject({
      status: 'Paused · tap',
      clockLabel: 'Start the match clock',
    });
    expect(model(raidOn()).header.status).toBe('Running · tap');
  });
});

describe('shirt order', () => {
  it('puts numbers first, numerically, then anything else, then nobody', () => {
    const shirts = { a: '10', b: '00', c: '3', d: 'C', e: undefined, f: '05', g: '5' };
    const sort = byJersey({ jersey: (id) => shirts[id] });
    expect(Object.keys(shirts).sort(sort)).toEqual(['b', 'c', 'f', 'g', 'a', 'd', 'e']);
  });
});
