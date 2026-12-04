// Everything the live console shows, worked out in one pass from the engine
// state the session replays and the raid the scorer is marking.
//
// Pure — no React, no clocks — so it is tested without a screen
// (src/tests/consoleModel.test.js), and computed once per change of the match
// or the draft: each chip then receives a handful of primitives, and a tap
// that changes one chip leaves the other twenty alone. What it promises (a
// raid's points, a do-or-die, whether a bonus is open) is read from the same
// rules the engine applies, so the console never shows an outcome the server
// would record differently.
import { halfDurationSecondsFor } from '../../../sports/kabaddi/rules.js';
import { PHASES } from '../../../sports/kabaddi/engine.js';
import { bonusAllowed, isEmptyRaid, raidOutcome } from '../../live/console/consoleDraft.js';
import { sideLabels } from '../../live/console/playerLabels.js';

const SIDES = ['A', 'B'];
const IN_PLAY = [PHASES.FIRST_HALF, PHASES.SECOND_HALF];
const K = 'app.control.console';

export const otherSide = (side) => (side === 'A' ? 'B' : 'A');

// Shirt order, numerically: 00, 3, 05, 5, 07, 8, 33. A shirt that is not a
// number goes after those that are, and a player without one goes last. The
// order never depends on who is out, so a chip does not move when he is.
export function byJersey(directory) {
  const key = (id) => {
    const jersey = directory.jersey(id);
    if (jersey === undefined || jersey === null || jersey === '') return [2, 0, ''];
    const text = String(jersey);
    const number = Number(text);
    return Number.isFinite(number) ? [0, number, text] : [1, 0, text];
  };
  return (a, b) => {
    const [ga, na, ta] = key(a);
    const [gb, nb, tb] = key(b);
    if (ga !== gb) return ga - gb;
    if (na !== nb) return na - nb;
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  };
}

/**
 * Each side's chip labels and shirt order, from the kick-off lineups — every
 * player a side can field, whichever list he is on — so both are worked out
 * once per match and directory, never per tap: `{ A: { label, rank }, B }`,
 * each a Map by player id.
 */
export function chipLabels(setup, directory) {
  return Object.fromEntries(
    SIDES.map((side) => {
      const lineup = setup.teams[side];
      const players = [...lineup.starting, ...lineup.substitutes];
      const rank = new Map([...players].sort(byJersey(directory)).map((id, index) => [id, index]));
      return [side, { label: sideLabels(players, directory.playerName), rank }];
    }),
  );
}

/**
 * `t` with every answer kept: the console asks for the same few dozen phrases
 * on every tap, and i18next (plural rules included) is not free on a phone.
 * One per language — a new `t` is a new cache.
 */
export function cachedTranslator(t) {
  const answers = new Map();
  return (key, params) => {
    const id = params ? `${key}|${Object.values(params).join('|')}` : key;
    let text = answers.get(id);
    if (text === undefined) {
      text = t(key, params);
      answers.set(id, text);
    }
    return text;
  };
}

function chipsFor(team, directory, side, isOn, t) {
  const byRank = (a, b) => (side.rank.get(a) ?? 0) - (side.rank.get(b) ?? 0);
  return [...team.onCourt, ...team.out].sort(byRank).map((id) => {
    const outIndex = team.out.indexOf(id);
    const out = outIndex >= 0;
    return {
      id,
      number: String(directory.jersey(id) ?? '–'),
      label: out ? t(`${K}.outSlot`, { number: outIndex + 1 }) : (side.label.get(id) ?? '—'),
      fullName: directory.playerName(id),
      state: out ? 'out' : isOn(id) ? 'on' : 'idle',
    };
  });
}

function phaseLabel(state, t) {
  if (IN_PLAY.includes(state.phase)) return t('phase.half', { half: state.half });
  return t(`phase.${state.phase}`);
}

function primaryFor({ raid, draft, doOrDie, defenders, rules, code, t }) {
  if (!raid) return { kind: 'none', label: t(`${K}.selectRaider`), main: '—' };
  if (!isEmptyRaid(draft)) {
    // Every mark stops the raid clock, so a marked draft always has a duration.
    const outcome = raidOutcome(
      { ...draft, durationSeconds: draft.durationSeconds ?? 0 },
      defenders,
      rules,
    );
    if (outcome?.kind === 'tackle') {
      const defence = t(`${K}.teamPoints`, { team: code.defending, points: outcome.points });
      return {
        kind: 'complete',
        label: t('console.completeRaid'),
        main: outcome.bonusPoint
          ? `${t(`${K}.teamPoints`, { team: code.raiding, points: outcome.bonusPoint })} · ${defence}`
          : defence,
      };
    }
    if (outcome?.kind === 'points') {
      return {
        kind: 'complete',
        label: t('console.completeRaid'),
        main: t(`${K}.teamPoints`, { team: code.raiding, points: outcome.points }),
      };
    }
  }
  if (doOrDie) {
    return {
      kind: 'doOrDie',
      label: t(`${K}.doOrDieNoPoint`),
      main: t(`${K}.raiderOut`, { team: code.defending, points: rules.doOrDieFailPoints }),
    };
  }
  return { kind: 'empty', label: t('console.emptyRaid'), main: t(`${K}.noPoints`) };
}

/**
 * The new model with every part that has not changed replaced by the same part
 * of the previous one. The screen's components are memoized, so a part handed
 * over unchanged — the header during a touch, the raid row during a tackle —
 * is a component that does not render at all. Works on the model's plain data
 * (objects, arrays, primitives); it holds no functions.
 */
export function shareUnchanged(previous, next) {
  if (Object.is(previous, next)) return previous;
  if (!previous || !next || typeof previous !== 'object' || typeof next !== 'object') return next;
  if (Array.isArray(next)) {
    if (!Array.isArray(previous)) return next;
    let same = previous.length === next.length;
    const shared = next.map((item, index) => {
      const kept = shareUnchanged(previous[index], item);
      if (kept !== previous[index]) same = false;
      return kept;
    });
    return same ? previous : shared;
  }
  if (Array.isArray(previous)) return next;
  const keys = Object.keys(next);
  let same = keys.length === Object.keys(previous).length;
  const shared = {};
  for (const key of keys) {
    shared[key] = shareUnchanged(previous[key], next[key]);
    if (shared[key] !== previous[key]) same = false;
  }
  return same ? previous : shared;
}

/**
 * @param {object} input
 * @param {object} input.state The engine state.
 * @param {object} input.rules The match's rules (`setup.rules`).
 * @param {object} input.draft The raid being marked (consoleDraft.js).
 * @param {object} input.directory `matchDirectory(match)`.
 * @param {object} input.labels `chipLabels(state, directory)`.
 * @param {Array}  input.actions The local log, to know whether anything can be undone.
 * @param {(key: string, params?: object) => string} input.t
 */
export function buildConsoleModel({ state, rules, draft, directory, labels, actions, t }) {
  const inPlay = IN_PLAY.includes(state.phase);
  const tieBreak = state.phase === PHASES.TIE_BREAKER ? state.tieBreak : null;
  // A raider can be sent in during either half, and in a tie-breaker nobody
  // has won yet.
  const raidOpen = inPlay || Boolean(tieBreak && !tieBreak.winner);
  const raid = state.currentRaid ?? null;
  const raidingSide = raid?.team ?? state.nextRaidingTeam;
  const defendingSide = otherSide(raidingSide);
  const attack = state.teams[raidingSide];
  const defence = state.teams[defendingSide];
  const defenders = defence.onCourt.length;
  const code = {
    raiding: directory.teamShort(raidingSide),
    defending: directory.teamShort(defendingSide),
  };
  const doOrDie = raidOpen && attack.emptyRaidStreak >= rules.doOrDieAfterEmptyRaids;
  const superTackle = defenders <= rules.superTackleMaxDefenders;

  const teams = Object.fromEntries(
    SIDES.map((side) => [
      side,
      {
        code: directory.teamShort(side),
        score: state.score[side],
        raiding: raidOpen && side === raidingSide,
        role: t(raidOpen && side === raidingSide ? 'console.raiding' : 'console.defending'),
      },
    ]),
  );

  const matLines = Object.fromEntries(
    SIDES.map((side) => {
      const team = state.teams[side];
      const out = team.out.length
        ? t(`${K}.outList`, { list: team.out.map((id) => directory.jersey(id) ?? '–').join(' → ') })
        : t('console.nobodyOut');
      return [
        side,
        {
          code: directory.teamShort(side),
          raiding: raidOpen && side === raidingSide,
          text: `${t(`${K}.onMat`, { count: team.onCourt.length })} · ${out}`,
        },
      ];
    }),
  );

  const bonusOpen = Boolean(raid) && bonusAllowed(defenders, rules);
  let bonus;
  if (!bonusOpen) {
    bonus = {
      state: 'unavailable',
      sub: bonusAllowed(defenders, rules)
        ? ''
        : t(`${K}.bonusNeeds`, { count: rules.bonusMinDefenders }),
    };
  } else {
    bonus = draft.bonus ? { state: 'on', sub: t(`${K}.bonusOn`) } : { state: 'off', sub: '' };
  }

  // Each row keeps the other team's chips ready underneath (ChipSection.jsx),
  // as they will look once the row is theirs: nothing marked. Worked out once
  // per team, not per row.
  const unmarked = () => false;
  const standby = {
    raid: chipsFor(defence, directory, labels[defendingSide], unmarked, t),
    defence: chipsFor(attack, directory, labels[raidingSide], unmarked, t),
  };

  const tackleHint = draft.tackled.length
    ? t(`${K}.tackledCount`, { count: draft.tackled.length })
    : t(`${K}.tapTackler`);

  return {
    raidOpen,
    inPlay,
    inTieBreaker: Boolean(tieBreak),
    raidingSide,
    defendingSide,
    header: {
      teams,
      half: phaseLabel(state, t),
      status: !inPlay
        ? ''
        : state.activeTimeout
          ? t(`${K}.timeoutTap`)
          : t(state.clock.running ? `${K}.clockRunning` : `${K}.clockPaused`),
      // The side the next raid can be handed to by tapping it: the defending
      // side, while nobody is on the mat — the controller's manual override.
      tapSide: inPlay && !raid ? defendingSide : null,
      clock: {
        elapsedMs: state.clock.elapsedMs,
        runningSince: state.clock.runningSince,
        totalSeconds: inPlay ? halfDurationSecondsFor(rules, state.half) : 0,
      },
      clockLabel: t(state.clock.running ? 'console.pauseClock' : 'console.startClock'),
    },
    raidBar: {
      title: t(`${K}.raidNumber`, {
        number: raid
          ? raid.raidNumber
          : tieBreak
            ? tieBreak.raids.length + 1
            : state.raidNumber + 1,
        team: code.raiding,
      }),
      doOrDie,
      tag: doOrDie
        ? t('console.doOrDie')
        : t(`${K}.emptyCount`, {
            count: attack.emptyRaidStreak,
            max: rules.doOrDieAfterEmptyRaids,
          }),
      raid: raid ? { elapsedMs: raid.elapsedMs, runningSince: raid.runningSince } : null,
      raidSeconds: rules.raidClockSeconds,
      frozenSeconds: raid ? draft.durationSeconds : null,
    },
    matLines,
    sections: {
      raid: {
        title: `${t('console.raidList')} · ${code.raiding}`,
        hint: t('console.raidListHint'),
        side: raidingSide,
        chips: chipsFor(attack, directory, labels[raidingSide], (id) => raid?.raider === id, t),
        standby: standby.raid,
      },
      touch: {
        title: `${t('console.touchPoint')} · ${code.defending}`,
        hint: draft.touched.length
          ? t(`${K}.touchedCount`, { count: draft.touched.length })
          : t(`${K}.tapTouched`),
        side: defendingSide,
        chips: chipsFor(
          defence,
          directory,
          labels[defendingSide],
          (id) => draft.touched.includes(id),
          t,
        ),
        standby: standby.defence,
      },
      tackle: {
        title: `${t('console.tacklePoint')} · ${code.defending}`,
        hint: superTackle
          ? `${t(`${K}.superTackle`, { points: 1 + rules.superTackleBonus })} · ${tackleHint}`
          : tackleHint,
        side: defendingSide,
        chips: chipsFor(
          defence,
          directory,
          labels[defendingSide],
          (id) => draft.tackled.includes(id),
          t,
        ),
        standby: standby.defence,
      },
    },
    bonus,
    primary: primaryFor({ raid, draft, doOrDie, defenders, rules, code, t }),
    // A finished match takes no live write, so nothing on it can be taken back.
    canUndo: state.phase !== PHASES.FULL_TIME && actions.some((action) => !action.undone),
    defendersOnCourt: defence.onCourt,
  };
}
