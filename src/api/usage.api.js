// Adapted from frontend/src/api/usage.api.js: the app only reports.
import { apiClient, unwrap } from './client.js';

export const usageApi = {
  boardSessions: (body) => apiClient.post('/usage/board-sessions', body).then(unwrap),
  // The app only: how many open it, and how many of them are signed in.
  appVisit: (body) => apiClient.post('/usage/app-visit', body).then(unwrap),
};
