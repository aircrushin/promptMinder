'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import { PERSONAL_TEAM_ID, TEAM_STORAGE_KEY } from '@/lib/team-storage.js'

const TeamContext = createContext(null)
const TEAM_LIST_CACHE_KEY = 'promptminder:teams:cache'
const TEAM_LIST_CACHE_TTL_MS = 5 * 60 * 1000
const WORKSPACE_ROUTE_REGEX = /^\/(prompts|teams|tags)(\/|$)/

function readTeamListCache(userId) {
  if (typeof window === 'undefined' || !userId) return null
  try {
    const raw = window.sessionStorage.getItem(TEAM_LIST_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (
      !parsed ||
      parsed.userId !== userId ||
      !Array.isArray(parsed.teams) ||
      typeof parsed.ts !== 'number' ||
      Date.now() - parsed.ts >= TEAM_LIST_CACHE_TTL_MS
    ) {
      return null
    }
    return parsed.teams
  } catch {
    return null
  }
}

function writeTeamListCache(userId, teams) {
  if (typeof window === 'undefined' || !userId) return
  try {
    window.sessionStorage.setItem(
      TEAM_LIST_CACHE_KEY,
      JSON.stringify({ userId, teams, ts: Date.now() })
    )
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function clearTeamListCache() {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(TEAM_LIST_CACHE_KEY)
  } catch {
    // Ignore storage errors
  }
}

export function TeamProvider({ children }) {
  const pathname = usePathname()
  const { isSignedIn, user } = useUser()
  const userId = user?.id || null
  const isWorkspaceRoute = WORKSPACE_ROUTE_REGEX.test(pathname || '')
  const [teams, setTeams] = useState([])
  const [activeTeamId, setActiveTeamId] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const initializedRef = useRef(false)

  const persistPreference = useCallback((teamId) => {
    if (typeof window === 'undefined') {
      return
    }

    if (teamId) {
      window.localStorage.setItem(TEAM_STORAGE_KEY, teamId)
    } else {
      window.localStorage.setItem(TEAM_STORAGE_KEY, PERSONAL_TEAM_ID)
    }
  }, [])

  const applyActiveTeamFallback = useCallback((resolvedTeams, preferredId) => {
    const normalizedPreferredId = preferredId ?? null

    if (!resolvedTeams.length) {
      setActiveTeamId(null)
      persistPreference(null)
      return
    }

    if (normalizedPreferredId === null || normalizedPreferredId === PERSONAL_TEAM_ID) {
      setActiveTeamId(null)
      persistPreference(null)
      return
    }
    const activeOrPending = resolvedTeams.filter((team) => team.status === 'active')
    const hasPreferred =
      normalizedPreferredId && activeOrPending.some((team) => team.team.id === normalizedPreferredId)

    if (hasPreferred) {
      setActiveTeamId(normalizedPreferredId)
      persistPreference(normalizedPreferredId)
      return
    }

    if (activeOrPending.length > 0) {
      const nextId = activeOrPending[0].team.id
      setActiveTeamId(nextId)
      persistPreference(nextId)
      return
    }

    const fallbackId = resolvedTeams[0].team.id
    setActiveTeamId(fallbackId)
    persistPreference(fallbackId)
  }, [persistPreference])

  const fetchTeams = useCallback(async ({ force = false } = {}) => {
    if (!isSignedIn) {
      setTeams([])
      setActiveTeamId(null)
      clearTeamListCache()
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(TEAM_STORAGE_KEY)
      }
      return
    }

    if (!force) {
      const cachedTeams = readTeamListCache(userId)
      if (cachedTeams) {
        setTeams(cachedTeams)
        let storedId = null
        if (typeof window !== 'undefined') {
          storedId = window.localStorage.getItem(TEAM_STORAGE_KEY)
        }
        applyActiveTeamFallback(cachedTeams, storedId)
        return
      }
    }

    setLoading(true)
    setError(null)

    try {
      const response = await fetch('/api/teams', {
        headers: {
          'Content-Type': 'application/json'
        },
        cache: 'no-store'
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload?.error || 'Failed to load teams')
      }

      const payload = await response.json()
      const resolvedTeams = payload?.teams || []

      setTeams(resolvedTeams)
      writeTeamListCache(userId, resolvedTeams)

      let storedId = null
      if (typeof window !== 'undefined') {
        storedId = window.localStorage.getItem(TEAM_STORAGE_KEY)
      }

      applyActiveTeamFallback(resolvedTeams, storedId)
    } catch (err) {
      console.error('[TeamProvider] load error', err)
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [applyActiveTeamFallback, isSignedIn, userId])

  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true
      if (typeof window !== 'undefined') {
        const storedId = window.localStorage.getItem(TEAM_STORAGE_KEY)
        if (storedId === PERSONAL_TEAM_ID) {
          setActiveTeamId(null)
        } else if (storedId) {
          setActiveTeamId(storedId)
        }
      }
    }
  }, [])

  useEffect(() => {
    if (!isSignedIn) {
      fetchTeams()
      return
    }
    // 仅在工作区路由按需加载团队列表，避免浏览公开/静态页时触发 /api/teams 唤醒数据库
    if (!isWorkspaceRoute) {
      return
    }
    fetchTeams()
  }, [fetchTeams, isSignedIn, isWorkspaceRoute])

  const refresh = useCallback(() => fetchTeams({ force: true }), [fetchTeams])

  const selectTeam = useCallback((teamId) => {
    const normalizedId = teamId ?? null
    setActiveTeamId(normalizedId)
    persistPreference(normalizedId)
  }, [persistPreference])

  const acceptInvite = useCallback(async (teamId) => {
    const response = await fetch(`/api/teams/${teamId}/members/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'active' })
    })

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}))
      throw new Error(payload?.error || 'Failed to accept invite')
    }

    await fetchTeams({ force: true })
  }, [fetchTeams])

  const leaveTeam = useCallback(async (teamId) => {
    const response = await fetch(`/api/teams/${teamId}/members/me`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}))
      throw new Error(payload?.error || 'Failed to leave team')
    }

    await fetchTeams({ force: true })
  }, [fetchTeams])

  const deleteTeam = useCallback(async (teamId) => {
    const response = await fetch(`/api/teams/${teamId}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}))
      throw new Error(payload?.error || 'Failed to delete team')
    }

    await fetchTeams({ force: true })
  }, [fetchTeams])

  const value = useMemo(() => {
    const activeMembership = teams.find((item) => item.team.id === activeTeamId) || null
    const activeTeam = activeMembership?.team || null
    const pendingInvites = teams.filter((item) => item.status === 'pending')
    const activeTeams = teams.filter((item) => item.status === 'active')

    return {
      teams,
      activeTeam,
      activeTeamId,
      activeMembership,
      isPersonal: activeTeamId === null,
      loading,
      error,
      refresh,
      selectTeam,
      pendingInvites,
      activeTeams,
      acceptInvite,
      leaveTeam,
      deleteTeam,
      hasActiveTeam: Boolean(activeMembership && activeMembership.status === 'active')
    }
  }, [teams, activeTeamId, loading, error, refresh, selectTeam, acceptInvite, leaveTeam, deleteTeam])

  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>
}

export function useTeam() {
  const context = useContext(TeamContext)
  if (!context) {
    throw new Error('useTeam must be used within a TeamProvider')
  }
  return context
}
