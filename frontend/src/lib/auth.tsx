import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from './api'

export interface Me {
  id: string
  username: string
  nickname?: string
  handle?: string
  signature?: string
  avatar?: string
  banner?: string
  level: number
  xp: number
  streak?: number
  checkInDate?: string
  role: string
  online?: boolean
  schoolId?: string
  studentNo?: string
  realName?: string
  gradYear?: string
  className?: string
  campus?: string
  levelStart?: number
  levelTarget?: number
  isRep?: boolean
  lastSeen?: string
  followers?: number
  following?: number
  isFollowing?: boolean
  followsMe?: boolean
  createdAt?: string
}

interface AuthState {
  me: Me | null
  loading: boolean
  unread: number
  refreshMe: () => Promise<Me | null>
  refreshUnread: () => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)
  const [unread, setUnread] = useState(0)

  const refreshMe = useCallback(async () => {
    try {
      const u = await api<Me>('/api/me')
      setMe(u)
      return u
    } catch {
      setMe(null)
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  const refreshUnread = useCallback(async () => {
    try {
      const d = await api<{ unread: number }>('/api/notifications')
      setUnread(d.unread || 0)
    } catch {
      /* 未登录或无通知时静默 */
    }
  }, [])

  const logout = useCallback(async () => {
    try { await api('/api/logout', { method: 'POST' }) } catch { /* ignore */ }
    setMe(null)
    setUnread(0)
  }, [])

  useEffect(() => {
    refreshMe().then(u => { if (u) refreshUnread() })
  }, [refreshMe, refreshUnread])

  // 心跳：每 30 秒续一次在线，页面在后台就停
  useEffect(() => {
    if (!me) return
    const beat = () => { if (!document.hidden) api('/api/ping', { method: 'POST' }).catch(() => {}) }
    beat()
    const timer = setInterval(beat, 30000)
    const onVis = () => { if (!document.hidden) beat() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVis) }
  }, [me?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(() => ({ me, loading, unread, refreshMe, refreshUnread, logout }), [me, loading, unread, refreshMe, refreshUnread, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return ctx
}
