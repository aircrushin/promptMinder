import { PERSONAL_TEAM_ID, TEAM_STORAGE_KEY } from '@/lib/team-storage.js';

class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

const withQuery = (path, params) => {
  const qs = new URLSearchParams(params).toString();
  return qs ? `${path}?${qs}` : path;
};

export class ApiClient {
  constructor(baseURL = '') {
    this.baseURL = baseURL;
  }

  async request(endpoint, options = {}) {
    const url = `${this.baseURL}${endpoint}`;
    const config = {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    };

    let preferredTeamId = options.teamId !== undefined
      ? (options.teamId ?? null)
      : (typeof window !== 'undefined' ? window.localStorage.getItem(TEAM_STORAGE_KEY) : null);

    if (preferredTeamId === PERSONAL_TEAM_ID) preferredTeamId = null;
    if (preferredTeamId && !config.headers['X-Team-Id']) {
      config.headers['X-Team-Id'] = preferredTeamId;
    }

    delete config.teamId;
    delete config.responseType;

    if (config.body && typeof config.body === 'object') {
      config.body = JSON.stringify(config.body);
    }

    try {
      const response = await fetch(url, config);
      if (response.ok && options.responseType === 'arrayBuffer') return response.arrayBuffer();
      let data = null;
      try {
        data = await response.json();
      } catch {
        // Ignore JSON parse error
      }
      if (!response.ok) {
        throw new ApiError(data?.error || `HTTP ${response.status}`, response.status, data);
      }
      return data;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError('Network error', 0, { originalError: error });
    }
  }

  async _streamPost(endpoint, payload) {
    const response = await fetch(`${this.baseURL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const data = await response.json();
      throw new ApiError(data.error || `HTTP ${response.status}`, response.status, data);
    }
    return response;
  }

  // Prompt API methods
  getPrompts(params = {}, { teamId } = {}) {
    const searchParams = new URLSearchParams(params);
    if (teamId) searchParams.set('teamId', teamId);
    return this.request(withQuery('/api/prompts', searchParams), { teamId });
  }
  getPrompt(id, options = {}) { return this.request(`/api/prompts/${id}`, options); }
  getPromptVersions(id, options = {}) { return this.request(`/api/prompts/${id}/versions`, options); }
  restorePromptVersion(id, { teamId } = {}) { return this.request(`/api/prompts/${id}/restore`, { method: 'POST', teamId }); }
  createPrompt(body, { teamId } = {}) { return this.request('/api/prompts', { method: 'POST', body, teamId }); }
  updatePrompt(id, body, { teamId } = {}) { return this.request(`/api/prompts/${id}`, { method: 'POST', body, teamId }); }
  deletePrompt(id, { teamId } = {}) { return this.request(`/api/prompts/${id}`, { method: 'DELETE', teamId }); }
  sharePrompt(id, { teamId } = {}) { return this.request(`/api/prompts/share/${id}`, { method: 'POST', teamId }); }
  copyPrompt(promptData, { teamId } = {}) {
    const body = promptData?.id && (promptData?.skill_package || promptData?.has_skill_package)
      ? { sourceId: promptData.id }
      : { promptData };
    return this.request('/api/prompts/copy', { method: 'POST', body, teamId });
  }
  getPromptChangeRequests(promptId, params = {}, { teamId } = {}) {
    return this.request(withQuery(`/api/prompts/${promptId}/change-requests`, params), { teamId });
  }
  getChangeRequests(params = {}, { teamId } = {}) {
    return this.request(withQuery('/api/change-requests', params), { teamId });
  }
  getChangeRequest(id, { teamId } = {}) { return this.request(`/api/change-requests/${id}`, { teamId }); }
  reviewChangeRequest(id, body, { teamId } = {}) { return this.request(`/api/change-requests/${id}`, { method: 'PATCH', body, teamId }); }
  getChangeRequestComments(id, { teamId } = {}) { return this.request(`/api/change-requests/${id}/comments`, { teamId }); }
  addChangeRequestComment(id, body, { teamId } = {}) { return this.request(`/api/change-requests/${id}/comments`, { method: 'POST', body, teamId }); }
  subscribePrompt(id, { teamId } = {}) { return this.request(`/api/prompts/${id}/subscription/me`, { method: 'POST', teamId }); }
  unsubscribePrompt(id, { teamId } = {}) { return this.request(`/api/prompts/${id}/subscription/me`, { method: 'DELETE', teamId }); }
  importConversationToPrompt(body) { return this.request('/api/prompts/import', { method: 'POST', body }); }

  // Tags API methods
  getTags({ teamId, includePublic = true } = {}) {
    const params = new URLSearchParams();
    if (teamId) params.set('teamId', teamId);
    if (!includePublic) params.set('includePublic', 'false');
    return this.request(withQuery('/api/tags', params), { teamId });
  }
  createTag(body, { teamId } = {}) { return this.request('/api/tags', { method: 'POST', body, teamId }); }
  updateTag(id, body, { teamId } = {}) { return this.request(`/api/tags?id=${id}`, { method: 'PATCH', body, teamId }); }
  deleteTag(id, { teamId } = {}) { return this.request(`/api/tags?id=${id}`, { method: 'DELETE', teamId }); }
  deleteTags(ids, { teamId } = {}) {
    const idsParam = Array.isArray(ids) ? ids.join(',') : ids;
    return this.request(`/api/tags?ids=${encodeURIComponent(idsParam)}`, { method: 'DELETE', teamId });
  }

  // Favorites API methods
  getFavorites(params = {}) { return this.request(withQuery('/api/favorites', params)); }
  addFavorite(promptId) { return this.request('/api/favorites', { method: 'POST', body: { promptId } }); }
  removeFavorite(promptId) { return this.request(`/api/favorites?promptId=${promptId}`, { method: 'DELETE' }); }
  checkFavorites(promptIds) {
    if (!promptIds || promptIds.length === 0) return Promise.resolve({ favorites: {} });
    return this.request(`/api/favorites/check?promptIds=${promptIds.join(',')}`);
  }

  // Streaming chat / generate
  chat(messages, options = {}) { return this._streamPost('/api/chat', { messages, ...options }); }
  generate(text) { return this._streamPost('/api/generate', { text }); }

  // Notifications & CLI tokens
  getNotifications(params = {}) { return this.request(withQuery('/api/notifications', params)); }
  markNotificationRead(id) { return this.request(`/api/notifications/${id}`, { method: 'PATCH', body: { is_read: true } }); }
  markAllNotificationsRead() { return this.request('/api/notifications/read-all', { method: 'POST' }); }
  getCliTokens() { return this.request('/api/cli-tokens'); }
  createCliToken(name) { return this.request('/api/cli-tokens', { method: 'POST', body: { name } }); }
  revokeCliToken(id) { return this.request(`/api/cli-tokens/${id}`, { method: 'DELETE' }); }
}

export const apiClient = new ApiClient();
export { ApiError };
export function useApiRequest() {
  return { apiClient, ApiError };
}
