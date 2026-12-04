// Adapted from frontend/src/api/matches.api.js — the public reads, the toss and
// lineups a match is set up with, and of the live control API what KhelScore
// Control's console reads or starts. The console's writes go out through
// api/liveWrites.api.js, as on the web.
import { recordServerTime } from '../lib/serverClock.js';
import { apiClient, unwrap } from './client.js';

const liveServerTime = (match) => match?.live?.serverTime;
const listServerTime = (page) => page?.serverTime;

// Every response that carries the server's time also tells the live clocks how
// far this device's clock is from the server's (lib/serverClock.js).
function timed(request, serverTimeOf = liveServerTime) {
  const sentAt = Date.now();
  return request().then((data) => {
    const serverTime = serverTimeOf(data);
    if (serverTime) recordServerTime(serverTime, sentAt, Date.now());
    return data;
  });
}

export const matchesApi = {
  // `{ items, pagination, serverTime }`
  list: (params) => timed(() => apiClient.get('/matches', { params }).then(unwrap), listServerTime),
  // Matches that count towards rankings, already grouped by the competition
  // they belong to and paged by group: `{ items, pagination, serverTime }`
  // where each item is `{ tournament, matchCount, matches }`.
  ranked: (params) =>
    timed(() => apiClient.get('/matches/ranked', { params }).then(unwrap), listServerTime),
  get: (id) => timed(() => apiClient.get(`/matches/${id}`).then(unwrap)),
  headToHead: (teamA, teamB) =>
    apiClient.get('/matches/head-to-head', { params: { teamA, teamB } }).then(unwrap),
  setup: (id, payload) => apiClient.put(`/admin/matches/${id}/setup`, payload).then(unwrap),
};

// Live Match Control: the console's own view of a match — the match, its whole
// action log and the kick-off setup the log is replayed from.
export const liveApi = {
  control: (id) => timed(() => apiClient.get(`/admin/matches/${id}/live`).then(unwrap)),
  start: (id) => timed(() => apiClient.post(`/admin/matches/${id}/start`).then(unwrap)),
  // A sound cue for the ground's big display: the server relays it to the
  // match room and the display makes the noise; this phone plays nothing.
  sound: (id, sound) => apiClient.post(`/admin/matches/${id}/sound`, { sound }).then(unwrap),
};

export const rankingsApi = {
  players: (params) => apiClient.get('/rankings/players', { params }).then(unwrap),
  overview: (params) => apiClient.get('/rankings/overview', { params }).then(unwrap),
  teams: (params) => apiClient.get('/rankings/teams', { params }).then(unwrap),
};
