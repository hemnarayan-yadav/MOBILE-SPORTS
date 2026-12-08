// Ported from frontend/src/utils/validation.js — the account, team and squad
// schemas the app uses, and the announce-a-tournament form's (unchanged).
// Client-side mirrors of the API's validation rules; messages are i18n keys,
// translated where the error is rendered. The API remains the authority.
import { z } from 'zod';
import { ORGANISER_ROLES } from './constants.js';
import { isKnownDistrict, isKnownState } from './india.js';
import { NAME_PROBLEMS, PERSON_NAME_MIN, TEAM_NAME_MIN, hasLetters, hasLink, nameProblem } from './nameRules.js';

const NAME_MAX_LENGTH = 100;
const TEAM_NAME_MAX_LENGTH = 80;
const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
const INDIAN_MOBILE_PATTERN = /^\+91[6-9]\d{9}$/;
const FIRST_FOUNDED_YEAR = 1900;

const normalizePhone = (value) => value.replace(/[\s\-().]/g, '');

// A person's or a team's name under utils/nameRules.js. `current` is the name
// already stored, when a form edits one: left as it is, it passes — it may have
// been given under an earlier rule.
const nameFieldOf = (min, max, tooShort, current) =>
  z
    .string()
    .trim()
    .max(max, 'validation.nameMax')
    .superRefine((value, ctx) => {
      if (current && value === current) return;
      const problem = nameProblem(value, min);
      if (!problem) return;
      const message = {
        [NAME_PROBLEMS.TOO_SHORT]: tooShort,
        [NAME_PROBLEMS.NO_LETTERS]: 'validation.nameLetters',
        [NAME_PROBLEMS.CHARACTERS]: 'validation.nameCharacters',
        [NAME_PROBLEMS.LINK]: 'validation.nameLink',
      }[problem];
      ctx.addIssue({ code: 'custom', message });
    });

const personNameField = (current) =>
  nameFieldOf(PERSON_NAME_MIN, NAME_MAX_LENGTH, 'validation.nameMin', current);
const teamNameField = (current) =>
  nameFieldOf(TEAM_NAME_MIN, TEAM_NAME_MAX_LENGTH, 'validation.teamNameMin', current);
const nameField = personNameField();

// A city, a ground, a venue: the name of somewhere, so it is written in letters
// and is not a link. "" is for the caller to allow or not.
const checkPlace = (value, ctx) => {
  if (!value) return;
  if (hasLink(value)) ctx.addIssue({ code: 'custom', message: 'validation.nameLink' });
  else if (!hasLetters(value)) ctx.addIssue({ code: 'custom', message: 'validation.placeLetters' });
};
// The title of a competition or an announcement.
const checkTitle = (value, ctx) => {
  if (hasLink(value)) ctx.addIssue({ code: 'custom', message: 'validation.nameLink' });
  else if (!hasLetters(value)) ctx.addIssue({ code: 'custom', message: 'validation.nameLetters' });
};
const placeText = (max) => z.string().trim().max(max, 'validation.tooLong').superRefine(checkPlace);

const emailField = z.string().trim().email('validation.emailInvalid');

const phoneField = z
  .string()
  .trim()
  .transform(normalizePhone)
  .refine((value) => PHONE_PATTERN.test(value), 'validation.phoneInvalid');

const urlField = z
  .string()
  .trim()
  .url('validation.urlInvalid')
  .refine((value) => /^https?:\/\//i.test(value), 'validation.urlInvalid');

const optionalField = (schema) => z.union([z.literal(''), schema]);

// The state/district pair as the forms hold it: flat strings, "" for "not
// chosen". Both default to "" so a caller with no location to give — an add
// form, a schema reused without the pickers — parses exactly as before.
const locationFields = {
  state: z
    .union([z.literal(''), z.string().refine(isKnownState, 'validation.stateUnknown')])
    .default(''),
  district: z.string().trim().max(80, 'validation.tooLong').default(''),
};

// A district only exists inside its state. StateDistrictFields already clears
// the district when the state changes, so this is the backstop for a pair that
// reached the schema some other way.
const checkLocation = (values, ctx) => {
  if (values.district && !values.state) {
    ctx.addIssue({ code: 'custom', path: ['district'], message: 'validation.districtNeedsState' });
  } else if (values.state && values.district && !isKnownDistrict(values.state, values.district)) {
    ctx.addIssue({ code: 'custom', path: ['district'], message: 'validation.districtNotInState' });
  }
};

const withLocation = (schema) => schema.superRefine(checkLocation);

// Form values → the API's nested shape. "" clears the field on the server.
export const toLocationPayload = ({ state, district }) => ({
  state: state || null,
  district: district || null,
});

// The API's nested shape → form values.
export const toLocationValues = (location) => ({
  state: location?.state ?? '',
  district: location?.district ?? '',
});
const optionalUrl = optionalField(urlField);
const text = (max) => z.string().trim().max(max, 'validation.tooLong');

// Number inputs arrive as strings; "" means "not set".
const optionalNumber = (schema) =>
  z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? null : Number(value)),
    z.union([z.null(), schema]),
  );
// <PhoneField /> already composes E.164 from the picked country code, so this
// only checks the result.
const requiredPhoneField = z
  .string()
  .trim()
  .min(1, 'validation.phoneRequired')
  .regex(PHONE_PATTERN, 'validation.phoneInvalid');

// OTP flows are India-only, matching the API.
const indianMobileField = requiredPhoneField.regex(INDIAN_MOBILE_PATTERN, 'validation.phoneIndia');

// A number somebody may simply not give. An empty field is not an error; a
// number that is there is still an Indian mobile, as the API requires.
const optionalIndianMobile = z.union([z.literal(''), indianMobileField]);

// The shirt number a player is known by: asked for at sign-up and kept on the
// profile, so it is defined before the schemas that need it. Text, not a
// number, so the shirt keeps its leading zero — "08" is the number worn, not 8
// — and the API stores exactly what was typed. A number that reaches the schema
// from saved data is read as its digits.
const JERSEY_PATTERN = /^\d{1,3}$/;
const jerseyField = z.preprocess(
  (value) => (typeof value === 'number' ? String(value) : value),
  z
    .string({ required_error: 'validation.required' })
    .trim()
    .min(1, 'validation.required')
    .regex(JERSEY_PATTERN, 'validation.jersey'),
);

// The measurements a player profile carries, shared by the player forms and the
// account's own profile screen. All three are optional and never block profile
// completion (API modules/users/profileState.js).
const sportsFields = {
  // "" means "not set", like the optional numbers below, so a caller with no
  // birthday to give parses exactly as one that cleared it.
  dob: z
    .union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.date')])
    .default(''),
  heightCm: optionalNumber(
    z
      .number({ invalid_type_error: 'validation.number' })
      .int()
      .min(100, 'validation.height')
      .max(250, 'validation.height'),
  ),
  weightKg: optionalNumber(
    z
      .number({ invalid_type_error: 'validation.number' })
      .min(30, 'validation.weight')
      .max(200, 'validation.weight'),
  ),
};

export const otpLoginSchema = z.object({ phone: indianMobileField });

// Signing up happens in two steps: the number alone (an Indian mobile, proved
// by a one-time code), then the rest of the account, where the email is
// genuinely optional.
export const registerPhoneSchema = z.object({ phone: indianMobileField });

// Sign-up on mobile asks for one thing: the account's name. The WhatsApp number
// is already proved in step one, the password is a throwaway placeholder, and
// the shirt number / email / state / district are picked later on the profile.
// (API auth.validation.registerSchema still requires `jerseyNumber`, which
// register.jsx fills from an invitation or a "0" default.)
export const registerProfileSchema = z.object({ name: nameField });

export const changePhoneSchema = z.object({ phone: indianMobileField });

// Which contact an account must keep depends on its role: organisers (Admin,
// Manager, Super Admin) are recovered by email, everyone else is reached on the
// phone — and only for a contact the account already has (mirrors
// contactRequirement() on the API).
export function profileSchemaFor(role, { hasPhone = false, hasEmail = false, currentName } = {}) {
  const organiser = ORGANISER_ROLES.includes(role);
  const mustKeepEmail = organiser && hasEmail;
  const mustKeepPhone = !organiser && hasPhone;

  return z
    .object({
      name: personNameField(currentName),
      email: mustKeepEmail ? emailField : optionalField(emailField),
      phone: mustKeepPhone ? requiredPhoneField : optionalField(phoneField),
      // The photo is not part of this form: it saves the moment it is uploaded
      // (app/dashboard/profile.jsx, PhotoSection).
      // The player half of the account (PATCH /users/me writes it to the
      // player profile). An organiser has no player profile, so the form does
      // not show these and the schema does not ask for them.
      ...(organiser ? {} : { jerseyNumber: jerseyField, ...sportsFields }),
      ...locationFields,
    })
    .refine((values) => Boolean(values.email || values.phone), {
      path: ['phone'],
      message: 'validation.contactRequired',
    })
    .superRefine(checkLocation);
}

export const teamSchemaFor = (currentName) => withLocation(
  z.object({
    name: teamNameField(currentName),
    shortName: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,5}$/, 'validation.shortName'),
    city: placeText(80),
    homeGround: placeText(120),
    foundedYear: optionalNumber(
      z
        .number({ invalid_type_error: 'validation.number' })
        .int('validation.number')
        .min(FIRST_FOUNDED_YEAR, 'validation.foundedYear')
        .max(new Date().getFullYear(), 'validation.foundedYear'),
    ),
    description: text(1000),
    logoUrl: optionalUrl,
    // `#rrggbb` from the logo or a swatch; empty draws the default band.
    accentColor: z
      .union([z.literal(''), z.string().regex(/^#[0-9a-fA-F]{6}$/, 'validation.accentColor')])
      .optional(),
    // The coach and the team's own manager. Both are optional, and so is each
    // half of them. `.optional()` as well as empty-allowed, so a form that
    // does not offer these fields still validates.
    coachName: placeText(100).optional(),
    coachPhone: optionalIndianMobile.optional(),
    teamManagerName: placeText(100).optional(),
    teamManagerPhone: optionalIndianMobile.optional(),
    ...locationFields,
  }),
);
export const teamSchema = teamSchemaFor();

const roleField = z.enum(['raider', 'defender', 'all_rounder'], {
  errorMap: () => ({ message: 'validation.required' }),
});

const profileFields = {
  photoUrl: optionalUrl,
  ...sportsFields,
  hometown: placeText(80),
  bio: text(500),
  ...locationFields,
};

export const playerProfileSchemaFor = (currentName) =>
  withLocation(z.object({ name: personNameField(currentName), ...profileFields }));
export const playerProfileSchema = playerProfileSchemaFor();
export const membershipSchema = z.object({ jerseyNumber: jerseyField, playingRole: roleField });
// The number a player wears in one of their own squads (profile, My teams).
export const ownJerseySchema = z.object({ jerseyNumber: jerseyField });

// A player who has no account yet, added straight into the squad
// (POST /teams/:teamId/players/direct). Name, number and jersey are required;
// the state and district are not. This replaced inviting a player by WhatsApp.
export const directPlayerSchema = withLocation(
  z.object({
    name: nameField,
    phone: indianMobileField,
    jerseyNumber: jerseyField,
    playingRole: roleField,
    ...locationFields,
  }),
);

// Finding a player who already has an account, by name or by mobile number
// (POST /users/search). Two characters is the API's own minimum.
export const playerSearchSchema = z.object({
  query: z.string().trim().min(2, 'app.searchMin').max(100, 'validation.tooLong'),
});

// Converts form strings to API payload values: "" → null for optional fields.
export function blankToNull(values, keys) {
  const result = { ...values };
  keys.forEach((key) => {
    if (result[key] === '') result[key] = null;
  });
  return result;
}

// Announcing a tournament somebody else is running. Mirrors the API
// (modules/tournament-notices): the poster and the five things a notice is
// found by — name, date, ground, state, district — every one of them required
// and typed by the organiser (owner, 2026-11-29).
const NOTICE_TITLE_MIN_LENGTH = 5;

export const noticeSchema = withLocation(
  z.object({
    posterUrl: z.string().trim().min(1, 'validation.posterRequired').pipe(urlField),
    title: z
      .string()
      .trim()
      .min(NOTICE_TITLE_MIN_LENGTH, 'validation.noticeTitleMin')
      .max(160, 'validation.tooLong')
      .superRefine(checkTitle),
    startDate: z.string().min(1, 'validation.required'),
    venue: z.string().trim().min(1, 'validation.required').max(160, 'validation.tooLong').superRefine(checkPlace),
    state: z.string().min(1, 'validation.required').refine(isKnownState, 'validation.stateUnknown'),
    district: z.string().trim().min(1, 'validation.required').max(80, 'validation.tooLong'),
  }),
);
