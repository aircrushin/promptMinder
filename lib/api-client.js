class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

import { PERSONAL_TEAM_ID, TEAM_STORAGE_KEY } from '@/lib/team-storage.js'

export class ApiClient {
  constructor(baseURL = '') {
    this.baseURL = baseURL;
    this.inFlightGets = new Map();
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

    const hasExplicitTeam = options.teamId !== undefined;

    let preferredTeamId;
    if (hasExplicitTeam) {
      preferredTeamId = options.teamId ?? null;
    } else {
      preferredTeamId = typeof window !== 'undefined'
        ? window.localStorage.getItem(TEAM_STORAGE_KEY)
        : null;
    }

    if (preferredTeamId === PERSONAL_TEAM_ID) {
      preferredTeamId = null
    }

    if (preferredTeamId && !config.headers['X-Team-Id']) {
      config.headers['X-Team-Id'] = preferredTeamId;
    }

    delete config.teamId;
    delete config.responseType;

    if (config.body && typeof config.body === 'object') {
      config.body = JSON.stringify(config.body);
    }

    const method = (config.method || 'GET').toUpperCase();
    const canDedupe =
      method === 'GET' &&
      !config.body &&
      !config.signal &&
      !options.skipDedupe;
    const dedupeKey = canDedupe
      ? `${url}::${config.headers['X-Team-Id'] || ''}::${options.responseType || 'json'}`
      : null;

    if (dedupeKey && this.inFlightGets.has(dedupeKey)) {
      return this.inFlightGets.get(dedupeKey);
    }

    const executeFetch = async () => {
      try {
        const response = await fetch(url, config);
        if (response.ok && options.responseType === 'arrayBuffer') return response.arrayBuffer();
        let data = null;
        try {
          data = await response.json();
        } catch (jsonError) {
          // Ignore JSON parse error
        }
        if (!response.ok) {
          throw new ApiError(
            data?.error || `HTTP ${response.status}`,
            response.status,
            data
          );
        }
        return data;
      } catch (error) {
        if (error instanceof ApiError) {
          throw error;
        }
        throw new ApiError('Network error', 0, { originalError: error });
      }
    };

    if (!dedupeKey) {
      return executeFetch();
    }

    const requestPromise = executeFetch().finally(() => {
      if (this.inFlightGets.get(dedupeKey) === requestPromise) {
        this.inFlightGets.delete(dedupeKey);
      }
    });
    this.inFlightGets.set(dedupeKey, requestPromise);
    return requestPromise;
  }

  // Prompt API methods
  async getPrompts(params = {}, options = {}) {
    const { teamId } = options;
    const searchParams = new URLSearchParams(params);
    if (teamId) {
      searchParams.set('teamId', teamId);
    }
    const queryString = searchParams.toString();
    const endpoint = `/api/prompts${queryString ? `?${queryString}` : ''}`;
    return this.request(endpoint, { teamId });
  }

  async getPrompt(id, options = {}) {
    return this.request(`/api/prompts/${id}`, options);
  }

  async getPromptVersions(id, options = {}) {
    return this.request(`/api/prompts/${id}/versions`, options);
  }

  async restorePromptVersion(id, options = {}) {
    return this.request(`/api/prompts/${id}/restore`, {
      method: 'POST',
      teamId: options.teamId,
    });
  }

  async createPrompt(promptData, options = {}) {
    return this.request('/api/prompts', {
      method: 'POST',
      body: promptData,
      teamId: options.teamId,
    });
  }

  async updatePrompt(id, promptData, options = {}) {
    return this.request(`/api/prompts/${id}`, {
      method: 'POST',
      body: promptData,
      teamId: options.teamId,
    });
  }

  async deletePrompt(id, options = {}) {
    return this.request(`/api/prompts/${id}`, {
      method: 'DELETE',
      teamId: options.teamId,
    });
  }

  async sharePrompt(id, options = {}) {
    return this.request(`/api/prompts/share/${id}`, {
      method: 'POST',
      teamId: options.teamId,
    });
  }

  async copyPrompt(promptData, options = {}) {
    return this.request('/api/prompts/copy', {
      method: 'POST',
      body: promptData?.id && (promptData?.skill_package || promptData?.has_skill_package) ? { sourceId: promptData.id } : { promptData },
      teamId: options.teamId,
    });
  }

  async getPromptChangeRequests(promptId, params = {}, options = {}) {
    const searchParams = new URLSearchParams(params);
    const queryString = searchParams.toString();
    return this.request(
      `/api/prompts/${promptId}/change-requests${queryString ? `?${queryString}` : ''}`,
      { teamId: options.teamId }
    );
  }

  async createPromptChangeRequest(promptId, data = {}, options = {}) {
    return this.request(`/api/prompts/${promptId}/change-requests`, {
      method: 'POST',
      body: data,
      teamId: options.teamId,
    });
  }

  async createNewPromptChangeRequest(data, options = {}) {
    return this.request('/api/prompts/change-requests', {
      method: 'POST',
      body: data,
      teamId: options.teamId,
    });
  }

  async getChangeRequests(params = {}, options = {}) {
    const searchParams = new URLSearchParams(params);
    const queryString = searchParams.toString();
    return this.request(`/api/change-requests${queryString ? `?${queryString}` : ''}`, {
      teamId: options.teamId,
    });
  }

  async getChangeRequest(id, options = {}) {
    return this.request(`/api/change-requests/${id}`, { teamId: options.teamId });
  }

  async reviewChangeRequest(id, payload, options = {}) {
    return this.request(`/api/change-requests/${id}`, {
      method: 'PATCH',
      body: payload,
      teamId: options.teamId,
    });
  }

  async getChangeRequestComments(id, options = {}) {
    return this.request(`/api/change-requests/${id}/comments`, { teamId: options.teamId });
  }

  async addChangeRequestComment(id, payload, options = {}) {
    return this.request(`/api/change-requests/${id}/comments`, {
      method: 'POST',
      body: payload,
      teamId: options.teamId,
    });
  }

  async getPromptSubscription(id, options = {}) {
    return this.request(`/api/prompts/${id}/subscription/me`, { teamId: options.teamId });
  }

  async subscribePrompt(id, options = {}) {
    return this.request(`/api/prompts/${id}/subscription/me`, {
      method: 'POST',
      teamId: options.teamId,
    });
  }

  async unsubscribePrompt(id, options = {}) {
    return this.request(`/api/prompts/${id}/subscription/me`, {
      method: 'DELETE',
      teamId: options.teamId,
    });
  }

  async importConversationToPrompt(data) {
    return this.request('/api/prompts/import', {
      method: 'POST',
      body: data,
    });
  }

  // Tags API methods
  async getTags(options = {}) {
    const { teamId, includePublic = true } = options;
    let endpoint = '/api/tags';
    const params = new URLSearchParams();
    if (teamId) {
      params.set('teamId', teamId);
    }
    if (!includePublic) {
      params.set('includePublic', 'false');
    }
    const queryString = params.toString();
    if (queryString) {
      endpoint += `?${queryString}`;
    }
    return this.request(endpoint, { teamId });
  }

  // Public Tags API methods
  async getPublicTags(options = {}) {
    const { category, active = true } = options;
    let endpoint = '/api/public-tags';
    const params = new URLSearchParams();
    if (category) {
      params.set('category', category);
    }
    if (!active) {
      params.set('active', 'false');
    }
    const queryString = params.toString();
    if (queryString) {
      endpoint += `?${queryString}`;
    }
    return this.request(endpoint);
  }

  async createTag(tagData, options = {}) {
    return this.request('/api/tags', {
      method: 'POST',
      body: tagData,
      teamId: options.teamId,
    });
  }

  async updateTag(id, tagData, options = {}) {
    return this.request(`/api/tags?id=${id}`, {
      method: 'PATCH',
      body: tagData,
      teamId: options.teamId,
    });
  }

  async deleteTag(id, options = {}) {
    return this.request(`/api/tags?id=${id}`, {
      method: 'DELETE',
      teamId: options.teamId,
    });
  }

  async deleteTags(ids, options = {}) {
    const idsParam = Array.isArray(ids) ? ids.join(',') : ids;
    return this.request(`/api/tags?ids=${encodeURIComponent(idsParam)}`, {
      method: 'DELETE',
      teamId: options.teamId,
    });
  }

  // Favorites API methods
  async getFavorites(params = {}) {
    const searchParams = new URLSearchParams(params);
    const queryString = searchParams.toString();
    const endpoint = `/api/favorites${queryString ? `?${queryString}` : ''}`;
    return this.request(endpoint);
  }

  async addFavorite(promptId) {
    return this.request('/api/favorites', {
      method: 'POST',
      body: { promptId },
    });
  }

  async removeFavorite(promptId) {
    return this.request(`/api/favorites?promptId=${promptId}`, {
      method: 'DELETE',
    });
  }

  async checkFavorites(promptIds) {
    if (!promptIds || promptIds.length === 0) {
      return { favorites: {} };
    }
    return this.request(`/api/favorites/check?promptIds=${promptIds.join(',')}`);
  }

  // Chat API methods (for streaming responses)
  async chat(messages, options = {}) {
    const url = `${this.baseURL}/api/chat`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages, ...options }),
    });

    if (!response.ok) {
      const data = await response.json();
      throw new ApiError(
        data.error || `HTTP ${response.status}`,
        response.status,
        data
      );
    }

    return response; // Return the response for streaming
  }

  // Generate API methods (for streaming responses)
  async generate(text) {
    const url = `${this.baseURL}/api/generate`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    });

    if (!response.ok) {
      const data = await response.json();
      throw new ApiError(
        data.error || `HTTP ${response.status}`,
        response.status,
        data
      );
    }

    return response; // Return the response for streaming
  }

  async getTeamWorkflow(teamId) {
    return this.request(`/api/teams/${teamId}/workflow`, { teamId });
  }

  async updateTeamWorkflow(teamId, approvalEnabled) {
    return this.request(`/api/teams/${teamId}/workflow`, {
      method: 'PATCH',
      body: { approval_enabled: approvalEnabled },
      teamId,
    });
  }

  async getNotifications(params = {}) {
    const searchParams = new URLSearchParams(params);
    const queryString = searchParams.toString();
    return this.request(`/api/notifications${queryString ? `?${queryString}` : ''}`);
  }

  async markNotificationRead(id) {
    return this.request(`/api/notifications/${id}`, {
      method: 'PATCH',
      body: { is_read: true },
    });
  }

  async markAllNotificationsRead() {
    return this.request('/api/notifications/read-all', {
      method: 'POST',
    });
  }

  async getCliTokens() {
    return this.request('/api/cli-tokens');
  }

  async createCliToken(name) {
    return this.request('/api/cli-tokens', {
      method: 'POST',
      body: { name },
    });
  }

  async revokeCliToken(id) {
    return this.request(`/api/cli-tokens/${id}`, {
      method: 'DELETE',
    });
  }
}

// 创建单例实例
export const apiClient = new ApiClient();
export { ApiError };

// Hook for API operations with React Query style
export function useApiRequest() {
  return {
    apiClient,
    ApiError,
  };
} 
