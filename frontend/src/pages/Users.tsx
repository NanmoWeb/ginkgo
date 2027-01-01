import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { useTitle } from '@/lib/hooks'
import { Container } from '@/components/AppShell'
import { Avatar, EmptyBox, ErrorBox, PageHead } from '@/components/bits'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import type { Me } from '@/lib/auth'

interface Facets { grads: string[]; classes: string[]; campuses: string[] }
interface UsersResp { list: Me[]; page: number; pages: number; total: number }

export default function Users() {
  useTitle('用户广场')
  const [q, setQ] = useState('')
  const [grad, setGrad] = useState('')
  const [cls, setCls] = useState('')
  const [campus, setCampus] = useState('')
  const [online, setOnline] = useState(false)
  const [page, setPage] = useState(1)
  const [facets, setFacets] = useState<Facets>({ grads: [], classes: [], campuses: [] })
  const [data, setData] = useState<UsersResp | null>(null)
  const [error, setError] = useState('')
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    api<Facets>('/api/facets').then(setFacets).catch(() => {})
  }, [])

  const load = useCallback(async () => {
    setError('')
    const p = new URLSearchParams()
    if (q.trim()) p.set('q', q.trim())
    if (grad) p.set('grad', grad)
    if (cls) p.set('class', cls)
    if (campus) p.set('campus', campus)
    if (online) p.set('online', '1')
    p.set('page', String(page)); p.set('size', '12')
    try {
      setData(await api<UsersResp>(`/api/users?${p.toString()}`))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [q, grad, cls, campus, online, page])

  // 筛选条件变化时防抖重查，并回到第一页
  useEffect(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(load, 150)
    return () => window.clearTimeout(timer.current)
  }, [load])

  const changeFilter = (fn: () => void) => { fn(); setPage(1) }

  return (
    <Container>
      <PageHead title="用户广场" description="按学号建档的成员，可查看公开资料" />

      <div className="mb-5 flex flex-wrap gap-2.5 rounded-lg border border-border bg-card p-3.5 shadow-[0_1px_2px_rgba(16,24,40,.03)]">
        <Input value={q} onChange={e => changeFilter(() => setQ(e.target.value))} type="search" placeholder="搜昵称 / 用户名 / @handle / 签名" className="min-w-[200px] flex-1" />
        <Select value={grad} onChange={e => changeFilter(() => setGrad(e.target.value))} className="min-w-[130px]">
          <option value="">全部届</option>
          {facets.grads.map(v => <option key={v} value={v}>{v}</option>)}
        </Select>
        <Select value={cls} onChange={e => changeFilter(() => setCls(e.target.value))} className="min-w-[130px]">
          <option value="">全部班级</option>
          {facets.classes.map(v => <option key={v} value={v}>{v}</option>)}
        </Select>
        <Select value={campus} onChange={e => changeFilter(() => setCampus(e.target.value))} className="min-w-[130px]">
          <option value="">全部分校</option>
          {facets.campuses.map(v => <option key={v} value={v}>{v}</option>)}
        </Select>
        <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-[13px] text-muted-foreground">
          <input type="checkbox" checked={online} onChange={e => changeFilter(() => setOnline(e.target.checked))} className="accent-primary" />
          仅在线
        </label>
      </div>

      {error ? <ErrorBox message={error} onRetry={load} /> : !data ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3.5">
          {[0, 1, 2, 3, 4, 5].map(i => (
            <div key={i} className="flex gap-3 rounded-lg border border-border bg-card p-[17px]">
              <Skeleton className="size-10 rounded-full" />
              <div className="flex-1"><Skeleton className="h-3.5 w-[38%]" /><Skeleton className="mt-2 h-3 w-full" /><Skeleton className="mt-1.5 h-3 w-[61%]" /></div>
            </div>
          ))}
        </div>
      ) : data.list.length === 0 ? (
        <EmptyBox title="没有符合条件的用户">试试换个关键词，或清空筛选条件。</EmptyBox>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3.5 max-sm:grid-cols-1">
          {data.list.map(u => (
            <Link key={u.id} to={`/profile?id=${encodeURIComponent(u.id)}`} className="flex items-start gap-3 rounded-lg border border-border bg-card p-[17px] shadow-[0_1px_2px_rgba(16,24,40,.03)] transition-all hover:-translate-y-0.5 hover:border-red-line hover:shadow-md">
              <Avatar user={u} size={34} />
              <div className="min-w-0">
                <div className="break-words font-semibold">{u.nickname}</div>
                <div className="text-xs text-muted-foreground">@{u.handle || u.username}</div>
                <div className="mt-1.5 break-words text-xs leading-normal text-muted-foreground">{u.signature || '这个人很低调，什么也没写。'}</div>
                <div className="mt-4 flex items-center gap-1.5">
                  <Badge variant="red">Lv.{u.level}</Badge>
                  {u.online ? <Badge variant="red">在线</Badge> : <Badge>离线</Badge>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {data && data.pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3.5">
          <Button size="sm" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>上一页</Button>
          <span className="text-[13px] text-muted-foreground">第 {data.page} / {data.pages} 页 · 共 {data.total} 人</span>
          <Button size="sm" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>下一页</Button>
        </div>
      )}
    </Container>
  )
}
