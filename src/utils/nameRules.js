// Ported from frontend/src/utils/nameRules.js (unchanged logic).
// What a new name must look like — a person's (accounts, players) and a
// team's. Mirrors the API (backend utils/nameRules.js), which is the authority.
//
// The rules apply to a name being given or changed, never to one that is
// already stored: an account or team named under the earlier two-character
// rule keeps its name through every other edit.

// "Ram" is a whole name, so a person needs three letters; a team needs four
// (owner, 2026-11-30).
export const PERSON_NAME_MIN = 3;
export const TEAM_NAME_MIN = 4;

// Code points rather than regex property escapes (the app's JavaScript engine
// does not take them everywhere): the copies of these rules must read the same
// names. Letters are Latin, Arabic-script (Urdu) and every Indic script.
const DIGITS = [
  [0x30, 0x39],
  [0x660, 0x669],
  [0x966, 0x96f],
];
const LATIN = [
  [0x41, 0x5a],
  [0x61, 0x7a],
  [0xc0, 0x24f],
];
const INDIC_AND_URDU = [
  [0x600, 0x6ff],
  [0x900, 0xdff],
];
// Combining accents, the joiners Indic scripts use, and the curly quotes and
// dash a phone keyboard types.
const NAME_MARKS = [
  [0x300, 0x36f],
  [0x200c, 0x200d],
  [0x2013, 0x2013],
  [0x2018, 0x2019],
];
// The punctuation names are written with. Emoji, "@", "#", "<" and the rest are
// left out.
const NAME_PUNCTUATION = " .,'`-_()/&+";

const within = (ranges, character) => {
  const code = character.codePointAt(0);
  return ranges.some(([from, to]) => code >= from && code <= to);
};
const isDigit = (character) => within(DIGITS, character);
const isLatin = (character) => within(LATIN, character);
const isLetter = (character) =>
  isLatin(character) || (within(INDIC_AND_URDU, character) && !isDigit(character));
const isNameCharacter = (character) =>
  isLetter(character) ||
  isDigit(character) ||
  within(NAME_MARKS, character) ||
  NAME_PUNCTUATION.includes(character);

const LINK = /https?:\/\/|www\.|[a-z0-9-]\.(?:com|in|net|org|info|xyz|io|co)(?![a-z])/i;
const MIN_DISTINCT_LETTERS = 2;

export const NAME_PROBLEMS = Object.freeze({
  TOO_SHORT: 'too_short',
  NO_LETTERS: 'no_letters',
  CHARACTERS: 'characters',
  LINK: 'link',
});

export const hasLink = (value) => LINK.test(value);

// At least two different letters: "1111" and "aaaa" name nothing.
export const hasLetters = (value) =>
  new Set([...value.toLowerCase()].filter(isLetter)).size >= MIN_DISTINCT_LETTERS;

// An Indic letter carries its own vowel, so "यश" is the same name as "Yash" in
// half the characters: one fewer is asked for where no Latin letter is used.
const minimumFor = (value, min) => ([...value].some(isLatin) ? min : min - 1);

/** What is wrong with a (trimmed) name, or null. */
export function nameProblem(value, min) {
  if (hasLink(value)) return NAME_PROBLEMS.LINK;
  if (value.length < minimumFor(value, min)) return NAME_PROBLEMS.TOO_SHORT;
  if (!hasLetters(value)) return NAME_PROBLEMS.NO_LETTERS;
  if (![...value].every(isNameCharacter)) return NAME_PROBLEMS.CHARACTERS;
  return null;
}
