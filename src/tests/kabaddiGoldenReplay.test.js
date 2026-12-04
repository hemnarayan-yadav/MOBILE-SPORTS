// Ported from frontend/src/tests/kabaddiGoldenReplay.test.js (Vitest → Jest: the test functions are Jest's globals).
//
import { replay, winnerSide } from '../sports/kabaddi/engine.js';
import fixture from './fixtures/kabaddiGoldenLogs.json';

// Parity guard for the ported engine. The fixture is the backend's own golden
// file (backend/src/tests/fixtures/kabaddiGoldenLogs.json, copied here and
// tracked by `npm run drift`): two saved action logs with the state and result
// the backend engine produces for them. The console replays actions locally, so
// a divergence here would mean the scorer's panel and the server disagree about
// a match that has already been played. Statistics are not asserted — the
// backend's stats.js is deliberately not ported, since the console has no use
// for it. A failure here means the port drifted: re-port, never edit the
// fixture.

// The log as it arrives from the API, where every timestamp is a string.
const fromApi = (actions) => actions.map((action) => ({ ...action, at: new Date(action.at) }));
const asStored = (value) => JSON.parse(JSON.stringify(value));

describe('the ported kabaddi engine replays saved logs exactly as the backend does', () => {
  for (const { name, setup, actions, expected } of fixture.scenarios) {
    it(`${name}: reaches the same final state and result`, () => {
      const state = replay(setup, fromApi(actions));

      expect(asStored(state)).toEqual(expected.state);
      expect(winnerSide(state)).toBe(expected.winner);
    });

    it(`${name}: reaches the same state at every checkpoint of the log`, () => {
      for (const checkpoint of expected.checkpoints) {
        const state = replay(setup, fromApi(actions.slice(0, checkpoint.actions)));
        expect(asStored(state)).toEqual(checkpoint.state);
      }
    });
  }
});
