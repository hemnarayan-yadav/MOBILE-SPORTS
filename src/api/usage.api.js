// Adapted from frontend/src/api/usage.api.js: the app only reports.
import { apiClient, unwrap } from './client.js';

export const usageApi = {
  boardSessions: (body) => apiClient.post('/usage/board-sessions', body).then(unwrap),
};
