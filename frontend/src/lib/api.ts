import { withBase } from './base'
export class ApiError extends Error {}

type ApiOpts = Omit<RequestInit, 'body'> & { json?: unknown; body?: BodyInit | null }

export async function api<T = unknown>(path: string, opts: ApiOpts = {}): Promise<T> {
  const { json, headers: h, ...rest } = opts
  const headers: Record<string, string> = { ...(h as Record<string, string>) }
  const init: RequestInit = { credentials: 'same-origin', ...rest, headers }
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(json)
  }
  const res = await fetch(withBase(path), init)
  let data: { ok?: boolean; error?: string; data?: T }
  try {
    data = await res.json()
  } catch {
    data = { ok: false, error: '响应解析失败' }
  }
  if (!res.ok || !data.ok) throw new ApiError(data.error || `请求失败 ${res.status}`)
  return data.data as T
}

export interface SsoConfig { enabled: boolean; authorizePath?: string }
let _sso: SsoConfig | null = null
export async function ssoConfig(): Promise<SsoConfig> {
  if (_sso) return _sso
  try { _sso = await api<SsoConfig>('/api/sso/config') } catch { _sso = { enabled: false } }
  return _sso
}
