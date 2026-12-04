// Ported from frontend/src/tests/consoleLabels.test.js (Vitest → Jest: the test functions are Jest's globals).
//
import { shortName, sideLabels } from '../components/live/console/playerLabels.js';

// What a chip is written with: a first name, unless two players of the same
// side share one — then the short form would point at either of them.

describe('player labels on a chip', () => {
  it('writes a first name and a last initial', () => {
    expect(shortName('Arjun Sharma')).toBe('Arjun S.');
    expect(shortName('Sandeep Kumar Nain')).toBe('Sandeep N.');
    expect(shortName('Rohit')).toBe('Rohit');
    expect(shortName('  Vikas   Yadav ')).toBe('Vikas Y.');
    expect(shortName('')).toBe('—');
    expect(shortName(undefined)).toBe('—');
  });

  it('writes the whole name when a side has two of the same first name', () => {
    const names = {
      p1: 'Arjun Sharma',
      p2: 'Arjun Malik',
      p3: 'Rohit Yadav',
      p4: 'Deepak',
    };
    const labels = sideLabels(Object.keys(names), (id) => names[id]);

    // Both Arjuns, so neither may be written as just "Arjun S."
    expect(labels.get('p1')).toBe('Arjun Sharma');
    expect(labels.get('p2')).toBe('Arjun Malik');
    // The others keep the short form.
    expect(labels.get('p3')).toBe('Rohit Y.');
    expect(labels.get('p4')).toBe('Deepak');
  });

  it('counts the whole side, bench included, so a substitute cannot surprise it', () => {
    const names = { a1: 'Manoj Kumar', a8: 'Manoj Singh' };
    const labels = sideLabels(['a1', 'a8'], (id) => names[id]);
    expect([...labels.values()]).toEqual(['Manoj Kumar', 'Manoj Singh']);
  });
});
