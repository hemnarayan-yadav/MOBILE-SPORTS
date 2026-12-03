// The squad a new team is built with in KhelScore Control, kept as plain rows so
// the rules can be tested without a screen. An Admin may not search player
// accounts, so every player is entered by name and mobile number; the server
// attaches a number that already has an account instead of creating a second
// one, and messages every player on WhatsApp once the team exists.
//
// The rules mirror the web's team builder (pages/dashboard/manager/TeamBuilder.jsx)
// and the API, which stays the authority.
import { KABADDI } from '../../../utils/constants.js';
import { teamSchema } from '../../../utils/validation.js';

// The team's own two fields, with the rules every team form uses. The rest of a
// team's details are its captain's to fill in from the KhelScore app.
export const newTeamSchema = teamSchema.innerType().pick({ name: true, shortName: true });

/**
 * Adds a player to the list. The first player captains the team until another
 * is chosen — a team is never without one. Returns the new list, or the reason
 * it was refused as an i18n key.
 */
export function addMember(rows, { name, phone, jerseyNumber, playingRole }) {
  if (rows.some((row) => row.phone === phone)) return { error: 'team.memberDuplicate' };
  if (rows.length >= KABADDI.maxTeamSquadSize) return { error: 'validation.squadFull' };
  return {
    rows: [...rows, { name, phone, jerseyNumber, playingRole, isCaptain: rows.length === 0 }],
  };
}

export const setCaptain = (rows, index) =>
  rows.map((row, i) => ({ ...row, isCaptain: i === index }));

// Removing the captain hands the armband to the first player left.
export function removeMember(rows, index) {
  const rest = rows.filter((_, i) => i !== index);
  if (rest.length === 0 || rest.some((row) => row.isCaptain)) return rest;
  return setCaptain(rest, 0);
}

// What stops the squad being sent, as an i18n key, or null.
export function squadProblem(rows) {
  if (rows.length < KABADDI.minSquadSize) return 'errors.squadTooSmall';
  if (rows.filter((row) => row.isCaptain).length !== 1) return 'validation.captainRequired';
  return null;
}

export const toNewTeamPayload = ({ name, shortName }, rows) => ({
  name,
  shortName,
  members: rows.map(({ name: memberName, phone, jerseyNumber, playingRole, isCaptain }) => ({
    name: memberName,
    phone,
    jerseyNumber,
    playingRole,
    isCaptain,
  })),
});
