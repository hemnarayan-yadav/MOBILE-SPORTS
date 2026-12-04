// What the control console's More sheet offers (components/control/console/
// moreModel.js), checked on states the engine itself produces.
import { buildMoreModel } from '../components/control/console/moreModel.js';
import i18n from '../i18n/index.js';
import { ACTION_TYPES, applyAction, createInitialState } from '../sports/kabaddi/engine.js';
import { setup } from './helpers/liveServer.js';

const t = i18n.getFixedT('en');
const START = Date.UTC(2026, 9, 12, 10, 0, 0);
let seq = 0;

function act(state, type, payload = {}, seconds = seq) {
  seq += 1;
  return applyAction(
    state,
    { seq, type, payload, at: new Date(START + seconds * 1000), undone: false },
    setup,
  );
}

const more = (state, rules = setup.rules, now = START + 60_000) =>
  buildMoreModel({ state, rules, now, t });

const raider = setup.teams.A.starting[0];

function inPlay() {
  seq = 0;
  return act(createInitialState(setup), ACTION_TYPES.START_CLOCK);
}

describe('in the first half', () => {
  it('offers the end of the half, time, and the team actions', () => {
    const view = more(inPlay());
    expect(view.phase).toMatchObject({ key: 'endHalf', label: 'End first half', enabled: true });
    expect(view.time).toBe(true);
    expect(view.teams.A).toMatchObject({
      technical: true,
      selfOut: true,
      injury: true,
      timeout: true,
    });
    expect(view.cancelRaid).toBe(false);
    expect(view.undoLastRaid).toBe(false);
  });

  it('closes the half and the timeout while a raid is on the mat, and opens Cancel raid', () => {
    const view = more(act(inPlay(), ACTION_TYPES.START_RAID, { raiderId: raider }));
    expect(view.phase.enabled).toBe(false);
    expect(view.teams.A.timeout).toBe(false);
    expect(view.cancelRaid).toBe(true);
    expect(view.forcedEnd).toBe(false);
  });

  it('offers Undo last raid once a raid of this half is recorded', () => {
    let state = act(inPlay(), ACTION_TYPES.START_RAID, { raiderId: raider });
    state = act(state, ACTION_TYPES.RAID, { raiderId: raider });
    expect(more(state).undoLastRaid).toBe(true);
  });
});

describe('the timeout allowance', () => {
  it('counts taken timeouts without the official rule, and never runs out', () => {
    const state = inPlay();
    state.teams.A.timeoutsUsed = 5;
    const view = more(state, { ...setup.rules, officialTimeoutRules: false });
    expect(view.teams.A).toMatchObject({ timeout: true, timeoutNote: '5 taken' });
  });

  it('counts down with the official rule, and closes at zero', () => {
    const rules = { ...setup.rules, officialTimeoutRules: true, timeoutsPerHalf: 2 };
    const state = inPlay();
    state.teams.A.timeoutsUsed = 2;
    expect(more(state, rules).teams.A).toMatchObject({ timeout: false, timeoutNote: '0 left' });
  });
});

describe('substitutions', () => {
  it('are open in play without the official rule, and only at a stoppage with it', () => {
    expect(
      more(inPlay(), { ...setup.rules, officialSubstitutionRule: false }).teams.A.substitution,
    ).toBe(true);
    expect(
      more(inPlay(), { ...setup.rules, officialSubstitutionRule: true }).teams.A.substitution,
    ).toBe(false);
  });

  it('need somebody on the bench', () => {
    const state = inPlay();
    state.teams.B.bench = [];
    expect(
      more(state, { ...setup.rules, officialSubstitutionRule: false }).teams.B.substitution,
    ).toBe(false);
  });
});

describe('between and after the halves', () => {
  it('offers the second half at half-time, and nothing on the clock', () => {
    const state = act(inPlay(), ACTION_TYPES.END_HALF);
    const view = more(state);
    expect(view.phase.key).toBe('startSecondHalf');
    expect(view.time).toBe(false);
    expect(view.teams.A.technical).toBe(false);
  });

  it('asks about a tie-breaker when a level second half is ended', () => {
    let state = act(inPlay(), ACTION_TYPES.END_HALF);
    state = act(state, ACTION_TYPES.START_SECOND_HALF);
    const view = more(state);
    expect(view.phase.key).toBe('endMatch');
    expect(view.endsLevel).toBe(true);
  });
});
