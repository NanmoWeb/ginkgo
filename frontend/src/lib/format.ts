export function friendlyError(msg: unknown): string {
  const s = String(msg ?? '')
  if (/Failed to fetch|NetworkError|Load failed/i.test(s)) return '网络连接失败，请检查网络后重试。'
  if (/\b5\d\d\b|Internal Server Error|Bad Gateway|Service Unavailable/i.test(s)) return '服务暂时不可用，请稍后再试；若持续出现请联系管理员。'
  if (/\b4\d\d\b/i.test(s)) return '请求未通过，请刷新页面后重新登录再试。'
  return s || '加载失败，请稍后再试。'
}

export const fmtDateTime = (s?: string) => (s || '').slice(0, 16).replace('T', ' ')
export const fmtDate = (s?: string) => (s || '').slice(0, 10)

export function timeAgo(s?: string): string {
  if (!s) return ''
  const t = new Date(s.replace(' ', 'T')).getTime()
  if (isNaN(t)) return fmtDateTime(s)
  const d = Math.floor((Date.now() - t) / 1000)
  if (d < 60) return '刚刚'
  if (d < 3600) return `${Math.floor(d / 60)} 分钟前`
  if (d < 86400) return `${Math.floor(d / 3600)} 小时前`
  if (d < 86400 * 30) return `${Math.floor(d / 86400)} 天前`
  return fmtDateTime(s).slice(0, 10)
}
