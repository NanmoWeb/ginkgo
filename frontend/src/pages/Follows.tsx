import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '@/lib/api'
import { useTitle } from '@/lib/hooks'
import { Container } from '@/components/AppShell'
import { Avatar, EmptyBox, ErrorBox, Loading, PageHead } from '@/components/bits'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { Me } from '@/lib/auth'

interface FollowResp { following: number; followers: number; list: Me[] }

export default function Follows() {
  useTitle('关注与粉丝')
  const [params] = useSearchParams()
  const id = params.get('id') || ''
  const tab = params.get('tab') === 'followers' ? 'followers' : 'following'
  const [user, setUser] = useState<Me | null>(null)
  const [data, setData] = useState<FollowResp | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams({ list: tab })
      if (id) qs.set('id', id)
      const [d, u] = await Promise.all([
        api<FollowResp>(`/api/follows?${qs.toString()}`),
        id ? api<{ list: Me[] }>(`/api/users?id=${encodeURIComponent(id)}`).then(r => r.list[0] || null) : Promise.resolve(null),
      ])
      setData(d)
      setUser(u)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [id, tab])

  useEffect(() => { load() }, [load])

  const href = (t: 'following' | 'followers') => `/follows?id=${encodeURIComponent(id)}&tab=${t}`

  return (
    <Container>
      <div className="pv-shell">
        <PageHead
          title={user ? `${user.nickname} 的${tab === 'following' ? '关注' : '粉丝'}` : tab === 'following' ? '关注' : '粉丝'}
          actions={<Button size="sm" asChild><Link to={id ? `/profile?id=${encodeURIComponent(id)}` : '/profile'}>返回个人页</Link></Button>}
        />

        <div className="pv-tabs" role="tablist">
          <Link to={href('following')} className={`pv-tab no-underline ${tab === 'following' ? 'on' : ''}`}>
            关注 · {data?.following ?? '—'}
          </Link>
          <Link to={href('followers')} className={`pv-tab no-underline ${tab === 'followers' ? 'on' : ''}`}>
            粉丝 · {data?.followers ?? '—'}
          </Link>
        </div>

        <div className="pv-body">
          {error ? <ErrorBox message={error} onRetry={load} /> : loading ? <Loading /> : !data || data.list.length === 0 ? (
            <EmptyBox title={`还没有${tab === 'following' ? '关注的人' : '粉丝'}`}>去用户广场逛逛，认识同学吧。</EmptyBox>
          ) : (
            <div className="pv-rows">
              {data.list.map(u => (
                <Link key={u.id} to={`/profile?id=${encodeURIComponent(u.id)}`} className="pv-row !no-underline hover:bg-secondary">
                  <Avatar user={u} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{u.nickname}</div>
                    <div className="truncate text-xs text-faint">@{u.handle || u.username}{u.signature ? ` · ${u.signature}` : ''}</div>
                  </div>
                  {u.isFollowing && u.followsMe && <Badge variant="green" className="text-[10.5px]">互关</Badge>}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </Container>
  )
}
