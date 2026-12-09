'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useUser } from '@clerk/nextjs';
import { PERSONAL_TEAM_ID, TEAM_STORAGE_KEY } from '@/lib/team-storage.js';

const TeamContext = createContext(null);
const TEAM_LIST_CACHE_KEY = 'promptminder:teams:cache';
const TEAM_LIST_CACHE_TTL_MS = 5 * 60 * 1000;
const WORKSPACE_ROUTE_REGEX = /^\/(prompts|teams|tags)(\/|$)/;

const getStoredTeamId = () => (typeof window !== 'undefined' ? window.localStorage.getItem(TEAM_STORAGE_KEY) : null);

function readTeamListCache(userId) {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(TEAM_LIST_CACHE_KEY) || 'null');
    if (!parsed || parsed.userId !== userId || !Array.isArray(parsed.teams) || typeof parsed.ts !== 'number' || Date.now() - parsed.ts >= TEAM_LIST_CACHE_TTL_MS) return null;
    return parsed.teams;
  } catch {
    return null;
  }
}

function writeTeamListCache(userId, teams) {
  if (typeof window === 'undefined' || !userId) return;
  try { window.sessionStorage.setItem(TEAM_LIST_CACHE_KEY, JSON.stringify({ userId, teams, ts: Date.now() })); } catch {}
}

function clearTeamListCache() {
  if (typeof window === 'undefined') return;
  try { window.sessionStorage.removeItem(TEAM_LIST_CACHE_KEY); } catch {}
}

export function TeamProvider({ children }) {
  const pathname = usePathname();
  const { isSignedIn, user } = useUser();
  const userId = user?.id || null;
  const isWorkspaceRoute = WORKSPACE_ROUTE_REGEX.test(pathname || '');
  const [teams, setTeams] = useState([]);
  const [activeTeamId, setActiveTeamId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const initializedRef = useRef(false);

  const persistPreference = useCallback((teamId) => {
    if (typeof window !== 'undefined') window.localStorage.setItem(TEAM_STORAGE_KEY, teamId || PERSONAL_TEAM_ID);
  }, []);

  const applyActiveTeamFallback = useCallback((resolvedTeams, preferredId) => {
    const pref = preferredId ?? null;
    let nextId = null;
    if (resolvedTeams.length && pref !== null && pref !== PERSONAL_TEAM_ID) {
      const active = resolvedTeams.filter((t) => t.status === 'active');
      if (active.some((t) => t.team.id === pref)) nextId = pref;
      else nextId = active[0]?.team.id || resolvedTeams[0].team.id;
    }
    setActiveTeamId(nextId);
    persistPreference(nextId);
  }, [persistPreference]);

  const fetchTeams = useCallback(async ({ force = false } = {}) => {
    if (!isSignedIn) {
      setTeams([]);
      setActiveTeamId(null);
      clearTeamListCache();
      if (typeof window !== 'undefined') window.localStorage.removeItem(TEAM_STORAGE_KEY);
      return;
    }
    if (!force) {
      const cached = readTeamListCache(userId);
      if (cached) {
        setTeams(cached);
        applyActiveTeamFallback(cached, getStoredTeamId());
        return;
      }
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/teams', { headers: { 'Content-Type': 'application/json' }, cache: 'no-store' });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload?.error || 'Failed to load teams');
      }
      const resolvedTeams = (await response.json())?.teams || [];
      setTeams(resolvedTeams);
      writeTeamListCache(userId, resolvedTeams);
      applyActiveTeamFallback(resolvedTeams, getStoredTeamId());
    } catch (err) {
      console.error('[TeamProvider] load error', err);
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [applyActiveTeamFallback, isSignedIn, userId]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const storedId = getStoredTeamId();
    if (storedId === PERSONAL_TEAM_ID) setActiveTeamId(null);
    else if (storedId) setActiveTeamId(storedId);
  }, []);

  useEffect(() => {
    if (!isSignedIn || isWorkspaceRoute) fetchTeams();
  }, [fetchTeams, isSignedIn, isWorkspaceRoute]);

  const refresh = useCallback(() => fetchTeams({ force: true }), [fetchTeams]);

  const selectTeam = useCallback((teamId) => {
    const normalizedId = teamId ?? null;
    setActiveTeamId(normalizedId);
    persistPreference(normalizedId);
  }, [persistPreference]);

  const runTeamMutation = useCallback(async (url, method, fallbackError, body) => {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload?.error || fallbackError);
    }
    await fetchTeams({ force: true });
  }, [fetchTeams]);

  const acceptInvite = useCallback((teamId) => runTeamMutation(`/api/teams/${teamId}/members/me`, 'PATCH', 'Failed to accept invite', { status: 'active' }), [runTeamMutation]);
  const leaveTeam = useCallback((teamId) => runTeamMutation(`/api/teams/${teamId}/members/me`, 'DELETE', 'Failed to leave team'), [runTeamMutation]);
  const deleteTeam = useCallback((teamId) => runTeamMutation(`/api/teams/${teamId}`, 'DELETE', 'Failed to delete team'), [runTeamMutation]);

  const value = useMemo(() => {
    const activeMembership = teams.find((item) => item.team.id === activeTeamId) || null;
    return {
      teams,
      activeTeam: activeMembership?.team || null,
      activeTeamId,
      activeMembership,
      isPersonal: activeTeamId === null,
      loading,
      error,
      refresh,
      selectTeam,
      pendingInvites: teams.filter((item) => item.status === 'pending'),
      activeTeams: teams.filter((item) => item.status === 'active'),
      acceptInvite,
      leaveTeam,
      deleteTeam,
      hasActiveTeam: Boolean(activeMembership && activeMembership.status === 'active'),
    };
  }, [teams, activeTeamId, loading, error, refresh, selectTeam, acceptInvite, leaveTeam, deleteTeam]);

  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeam() {
  const context = useContext(TeamContext);
  if (!context) throw new Error('useTeam must be used within a TeamProvider');
  return context;
}
