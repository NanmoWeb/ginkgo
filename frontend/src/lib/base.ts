// 前端可能挂在根路径，也可能挂在校验入口的 /test/nmkangaroo/gk/ 子路径下。
// 运行时探测前缀：所有 API 请求与静态资源引用都经 withBase() 拼接。
export const BASE =
  typeof location !== 'undefined' && location.pathname.startsWith('/test/nmkangaroo/gk')
    ? '/test/nmkangaroo/gk'
    : ''

export function withBase(p: string): string {
  if (!p.startsWith('/')) return p
  return BASE + p
}
