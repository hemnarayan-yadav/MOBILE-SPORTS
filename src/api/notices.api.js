// Adapted from frontend/src/api/notices.api.js — the public reads, announcing
// and reporting. The reported list a manager works through stays on the
// website, so that call is not here.
import { apiClient, unwrap } from './client.js';

export const noticesApi = {
  list: (params) => apiClient.get('/tournament-notices', { params }).then(unwrap),
  get: (id) => apiClient.get(`/tournament-notices/${id}`).then(unwrap),
  submit: (payload) => apiClient.post('/tournament-notices', payload).then(unwrap),
  remove: (id) => apiClient.delete(`/tournament-notices/${id}`).then(unwrap),
  report: (id, payload) => apiClient.post(`/tournament-notices/${id}/report`, payload).then(unwrap),
};
