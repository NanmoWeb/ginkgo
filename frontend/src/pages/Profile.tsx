import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useAuth, type Me } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { Container } from '@/components/AppShell'
import { Avatar, ErrorBox, Loading } from '@/components/bits'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Icon } from '@/lib/morph'
import { Num } from '@/lib/motion'
import { timeAgo, fmtDate } from '@/lib/format'
import { withBase } from '@/lib/base'

interface FollowResp {
  following: number; followers: number; isFollowing: boolean; followsMe: boolean; list?: Me[]
}
interface XPLog { id: string; amount: number; reason: string; createdAt: string }
interface Visit { user: Me; at: string }

const MAX_IMG = 10 * 1024 * 1024
const SCHOOL_NAMES: Record<string, string> = { fdfz: '复旦附中' }
const schoolLabel = (id?: string) => (id ? SCHOOL_NAMES[id] || id : '')

function levelPct(u: Me) {
  const span = (u.levelTarget || 0) - (u.levelStart || 0)
  return span > 0 ? Math.min(100, Math.round(((u.xp - (u.levelStart || 0)) / span) * 100)) : 100
}

function joinDate(createdAt?: string) {
  if (!createdAt) return ''
  const d = new Date(createdAt)
  return isNaN(d.getTime()) ? '' : `${d.getFullYear()} 年 ${d.getMonth() + 1} 月加入`
}

export default function Profile() {
  useTitle('个人页')
  const { me, refreshMe } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const id = params.get('id')
  const fileRef = useRef<HTMLInputElement>(null)
  const visitedRef = useRef('')

  const [user, setUser] = useState<Me | null>(null)
  const [follow, setFollow] = useState<FollowResp | null>(null)
  const [logs, setLogs] = useState<XPLog[]>([])
  const [visits, setVisits] = useState<Visit[]>([])
  const [tab, setTab] = useState<'overview' | 'timeline' | 'achievements'>('overview')
  const [listOpen, setListOpen] = useState(false)
  const [listKind, setListKind] = useState<'following' | 'followers'>('following')
  const [listItems, setListItems] = useState<Me[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const own = !!me && (!id || id === me.id)

  const load = useCallback(async () => {
    if (!me) return
    setError('')
    if (!id || id === me.id) {
      setUser(me)
      setFollow({ following: me.following || 0, followers: me.followers || 0, isFollowing: false, followsMe: false })
      setLogs([])
      api<XPLog[]>('/api/xp-log').then(setLogs).catch(() => {})
      api<{ list: Visit[] }>('/api/visits').then(d => setVisits(d.list || [])).catch(() => {})
      return
    }
    setUser(null)
    try {
      const [u, f, l] = await Promise.all([
        api<{ list: Me[] }>(`/api/users?id=${encodeURIComponent(id)}`),
        api<FollowResp>(`/api/follows?id=${encodeURIComponent(id)}`),
        api<XPLog[]>(`/api/xp-log?id=${encodeURIComponent(id)}`),
      ])
      setUser(u.list[0] || me)
      setFollow(f)
      setLogs(l)
      setVisits([])
      // 访问他人空间时记一条最近访客（仅本人可见），每次进入只记一次
      if (visitedRef.current !== id) {
        visitedRef.current = id
        api('/api/visits', { method: 'POST', json: { owner: id } }).catch(() => {})
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }, [id, me])

  useEffect(() => { load() }, [load])

  const openList = async (kind: 'following' | 'followers') => {
    if (!user) return
    setListKind(kind)
    setListOpen(true)
    setListItems([])
    try {
      const d = await api<FollowResp>(`/api/follows?id=${encodeURIComponent(user.id)}&list=${kind}`)
      setListItems(d.list || [])
    } catch (e) {
      toast((e as Error).message)
    }
  }

  const toggleFollow = async () => {
    if (!user || !follow || busy) return
    setBusy(true)
    try {
      const d = await api<FollowResp>('/api/follow', {
        method: 'POST',
        json: { id: user.id, action: follow.isFollowing ? 'unfollow' : 'follow' },
      })
      setFollow(d)
      setUser({ ...user, followers: d.followers, following: d.following })
    } catch (e) {
      toast((e as Error).message)
    }
    setBusy(false)
  }

  const onCover = async (file?: File) => {
    if (!file) return
    if (file.size > MAX_IMG) {
      toast('封面超过 10MB，请换一张小一些的图')
      return
    }
    const form = new FormData()
    form.append('banner', file)
    try {
      const u = await api<Me>('/api/banner', { method: 'POST', body: form })
      setUser(u)
      await refreshMe()
      toast('封面已更新')
    } catch (e) {
      toast((e as Error).message)
    }
  }

  const clearCover = async () => {
    try {
      const u = await api<Me>('/api/banner', { method: 'DELETE' })
      setUser(u)
      await refreshMe()
    } catch (e) {
      toast((e as Error).message)
    }
  }

  if (error) return <Container><ErrorBox message={error} onRetry={load} /></Container>
  if (!user || !follow) return <Container><Loading /></Container>

  const bannerURL = user.banner ? withBase(`/uploads/${encodeURIComponent(user.banner)}`) : ''
  const meta = [user.gradYear && `${user.gradYear} 届`, user.className, user.campus, joinDate(user.createdAt)]
    .filter(Boolean).join(' · ')
  const relLine = user.schoolId && user.role !== 'admin' ? schoolLabel(user.schoolId) : ''
  const mutual = follow.isFollowing && follow.followsMe
  const pct = levelPct(user)
  const days = user.createdAt ? Math.floor((Date.now() - new Date(user.createdAt).getTime()) / 86400000) : 0
  const span = (user.levelTarget || 0) - (user.levelStart || 0)
  const achievements = [
    { name: '初来乍到', desc: '入驻满 30 天', got: days >= 30 },
    { name: '持之以恒', desc: '连续签到 7 天', got: (user.streak || 0) >= 7 },
    { name: '日常打卡', desc: '连续签到 30 天', got: (user.streak || 0) >= 30 },
    { name: '资料齐备', desc: '填写签名、@handle 与头像', got: !!(user.signature && user.handle && user.avatar) },
    { name: 'Lv.10', desc: '累计获得 360 XP', got: (user.level || 1) >= 10 },
  ]

  return (
    <Container>
      <div className="pv-shell">
        <div className="pv-cover">
          {bannerURL ? (
            <div className="pv-cover-img" style={{ backgroundImage: `url('${bannerURL}')` }} />
          ) : (
            <img src={withBase('/assets/nanmo-crest.svg')} alt="" className="pv-cover-wm" />
          )}
          {own && (
            <div className="pv-cover-btn flex items-center gap-1.5">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden"
                onChange={e => { onCover(e.target.files?.[0]); e.target.value = '' }} />
              <Button size="sm" onClick={() => fileRef.current?.click()}><Icon name="upload" size={14} />更换封面</Button>
              {user.banner && <Button size="sm" onClick={clearCover}>恢复默认</Button>}
            </div>
          )}
        </div>

        <div className="pv-head">
          <div className="pv-head-top">
            <div className="pv-avatar">
              <Avatar user={user} size={84} className="rounded-[18px]" />
              {user.online && <span className="dot-on" />}
            </div>
            <div className="pv-identity">
              <h1 className="pv-name">
                <span>{user.nickname}</span>
                {user.role === 'admin' && <Badge variant="gold">管理员</Badge>}
                {user.isRep && <Badge variant="gold">试点负责人</Badge>}
                {mutual && <Badge variant="green">互关</Badge>}
              </h1>
              <div className="pv-handle">@{user.handle || user.username}</div>
              {meta && <div className="pv-meta">{meta}</div>}
              {relLine && <div className="pv-meta">{relLine}</div>}
              {user.signature && <div className="pv-sig">{user.signature}</div>}
              <div className="pv-rel">
                <button type="button" onClick={() => openList('following')}>
                  <Num value={follow.following} duration={520} /> 关注
                </button>
                <button type="button" onClick={() => openList('followers')}>
                  <Num value={follow.followers} duration={520} /> 粉丝
                </button>
              </div>
            </div>
            <div className="pv-actions">
              {own ? (
                <Button asChild size="sm"><Link to="/settings">编辑资料</Link></Button>
              ) : (
                <Button size="sm" variant={follow.isFollowing ? 'outline' : 'ink'} onClick={toggleFollow} disabled={busy}>
                  <Icon name={follow.isFollowing ? 'check' : 'plus'} size={15} />
                  {follow.isFollowing ? '已关注' : '关注'}
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="iconSm" aria-label="更多操作"><Icon name="more" size={16} /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  {own && <DropdownMenuItem onSelect={() => navigate('/settings')}>编辑资料</DropdownMenuItem>}
                  {!own && <DropdownMenuItem danger onSelect={() => navigate(`/ticket?category=report&content=${encodeURIComponent('举报用户 @' + (user.handle || user.username) + '：')}`)}>举报该用户</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="pv-lv">
            <div className="pv-lv-row">
              <span>Lv.<Num value={user.level} duration={360} /></span>
              <span>
                <Num value={user.xp} duration={520} /> / {user.levelTarget || user.xp} XP
                {span > 0 && ` · 距 Lv.${user.level + 1} 还差 ${(user.levelTarget || user.xp) - user.xp}`}
              </span>
            </div>
            <div className="pv-lv-bar"><i style={{ width: `${pct}%` }} /></div>
          </div>
        </div>

        <div className="pv-tabs" role="tablist">
          {([['overview', '概览'], ['timeline', '成长记录'], ['achievements', '成就']] as const).map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} className={`pv-tab ${tab === key ? 'on' : ''}`}
              onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>

        <div className="pv-body">
          {tab === 'overview' && (
            <>
              <div className="pv-sec-title">
                <span>最近成长</span>
                {logs.length > 3 && <button type="button" onClick={() => setTab('timeline')} className="cursor-pointer text-xs font-normal text-muted-foreground hover:text-foreground">查看全部</button>}
              </div>
              {logs.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">还没有经验记录，签到或完善资料后会显示在这里。</p>
              ) : (
                <div className="pv-rows">
                  {logs.slice(0, 3).map(l => (
                    <div key={l.id} className="pv-row">
                      <span>{l.reason}</span>
                      <span className="xp">+{l.amount} XP</span>
                      <span className="when">{fmtDate(l.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}

              {own && (
                <div className="mt-8">
                  <div className="pv-sec-title"><span>最近访客</span><span className="text-[11px] font-normal text-faint">仅你可见</span></div>
                  {visits.length === 0 ? (
                    <p className="text-[13px] text-muted-foreground">暂时还没有人来看过你的空间。</p>
                  ) : (
                    <div className="pv-rows">
                      {visits.map((v, i) => (
                        <Link key={i} to={`/profile?id=${encodeURIComponent(v.user.id)}`} className="pv-row !no-underline hover:bg-secondary">
                          <Avatar user={v.user} size={26} />
                          <span>{v.user.nickname}</span>
                          <span className="when">{timeAgo(v.at)}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'timeline' && (
            <>
              <div className="pv-sec-title"><span>全部成长记录</span></div>
              {logs.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">还没有经验记录。</p>
              ) : (
                <div className="pv-rows">
                  {logs.map(l => (
                    <div key={l.id} className="pv-row">
                      <span>{l.reason}</span>
                      <span className="xp">+{l.amount} XP</span>
                      <span className="when">{fmtDate(l.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === 'achievements' && (
            <div className="pv-ach">
              {achievements.map(a => (
                <div key={a.name} className={`pv-ach-item ${a.got ? 'got' : ''}`}>
                  <b>{a.name}</b>
                  <span>{a.desc}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 关注 / 粉丝列表弹层 */}
      <Modal
        open={listOpen}
        onOpenChange={setListOpen}
        title={
          <span className="flex items-center gap-3">
            <button type="button" onClick={() => openList('following')} className={`cursor-pointer ${listKind === 'following' ? 'font-semibold' : 'font-normal text-muted-foreground'}`}>
              关注 · {follow.following}
            </button>
            <button type="button" onClick={() => openList('followers')} className={`cursor-pointer ${listKind === 'followers' ? 'font-semibold' : 'font-normal text-muted-foreground'}`}>
              粉丝 · {follow.followers}
            </button>
          </span>
        }
        footer={
          <Button size="sm" asChild>
            <Link to={`/follows?id=${encodeURIComponent(user.id)}&tab=${listKind}`}>查看全部</Link>
          </Button>
        }
      >
        {listItems.length === 0 ? <p className="m-0 text-[13px] text-muted-foreground">暂时还没有{listKind === 'following' ? '关注的人' : '粉丝'}。</p> : (
          <div className="divide-y divide-line-soft">
            {listItems.slice(0, 8).map(u => (
              <Link key={u.id} to={`/profile?id=${encodeURIComponent(u.id)}`} onClick={() => setListOpen(false)}
                className="flex items-center gap-2.5 py-2.5 text-foreground no-underline hover:text-foreground">
                <Avatar user={u} size={32} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-medium">{u.nickname}</div>
                  <div className="truncate text-xs text-faint">@{u.handle || u.username}</div>
                </div>
                {u.isFollowing && u.followsMe && <Badge variant="green" className="text-[10.5px]">互关</Badge>}
              </Link>
            ))}
          </div>
        )}
      </Modal>
    </Container>
  )
}
