// The organiser's own reads and writes — KhelScore Control only. The same
// management endpoints the website's organiser pages call (`/admin/...`); the
// server scopes an Admin to their assigned tournaments, and a tournament an
// Admin creates is assigned to them.
import { apiClient, unwrap } from './client.js';

export const organiserApi = {
  // `{ items, pagination }`, newest first.
  tournaments: (params) => apiClient.get('/admin/tournaments', { params }).then(unwrap),
  createTournament: (payload) => apiClient.post('/admin/tournaments', payload).then(unwrap),
  setTournamentStatus: (id, status) =>
    apiClient.patch(`/admin/tournaments/${id}/status`, { status }).then(unwrap),
  // Existing teams straight into a competition, without an invitation.
  addTeams: (id, teamIds) =>
    apiClient.post(`/admin/tournaments/${id}/teams`, { teamIds }).then(unwrap),
  // A new team — captain and squad included — created straight into the
  // tournament. Resolves with the team.
  createTeamInTournament: (id, payload) =>
    apiClient.post(`/admin/tournaments/${id}/new-team`, payload).then(unwrap),
  // Takes an entered team back out. Refused while that team still has matches
  // scheduled in the competition, and once the competition is finished.
  removeTeam: (id, teamId) =>
    apiClient.delete(`/admin/tournaments/${id}/teams/${teamId}`).then(unwrap),
  // `{ items, pagination, serverTime }`.
  matches: (params) => apiClient.get('/admin/matches', { params }).then(unwrap),
  createMatch: (payload) => apiClient.post('/admin/matches', payload).then(unwrap),
  // An upcoming match only. Rule overrides merge field by field on the server,
  // so sending the half lengths leaves every other rule as it was.
  updateMatch: (id, changes) => apiClient.patch(`/admin/matches/${id}`, changes).then(unwrap),
  // Upcoming only, as on the website: the match is cancelled, not deleted, and
  // its followers are told. The reason is optional.
  cancelMatch: (id, reason) =>
    apiClient.patch(`/admin/matches/${id}/cancel`, { reason }).then(unwrap),
};
