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
    if (res.status === 413) throw new ApiError('图片过大，请压缩到 10MB 以内')
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new ApiError('服务暂时不可用，请稍后重试')
    }
    throw new ApiError(`请求失败（HTTP ${res.status}）`)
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
