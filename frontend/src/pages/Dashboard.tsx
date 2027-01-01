import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useAuth, type Me } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { fmtDate, fmtDateTime } from '@/lib/format'
import { Icon } from '@/lib/morph'
import { GainChip, Num, prefetchMotion, prefersReducedMotion } from '@/lib/motion'
import { Container } from '@/components/AppShell'
import { Avatar, EmptyBox, ErrorBox, LevelBar, PageHead } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface Dash {
  totalUsers: number
  onlineUsers: number
  onlineList: (Me & { id: string })[]
  recentUsers: Me[]
  notices: { title: string; body: string; createdAt: string }[]
}
interface Device { id: string; device?: string; ip?: string; createdAt: string; current?: boolean }
interface XpLog { reason: string; amount: number; createdAt: string }

function todayStr() {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export default function Dashboard() {
  useTitle('仪表盘')
  const { me, refreshMe } = useAuth()
  const [dash, setDash] = useState<Dash | null>(null)
  const [devices, setDevices] = useState<Device[] | null>(null)
  const [xpLogs, setXpLogs] = useState<XpLog[] | null>(null)
  const [error, setError] = useState('')
  const [checkinBusy, setCheckinBusy] = useState(false)
  const [gains, setGains] = useState<{ id: number; amount: number }[]>([])

  const loadDevices = useCallback(async () => {
    setDevices(await api<Device[]>('/api/sessions'))
  }, [])
  const loadXpLog = useCallback(async () => {
    setXpLogs(await api<XpLog[]>('/api/xp-log'))
  }, [])

  const loadAll = useCallback(async () => {
    setError('')
    setDash(null); setDevices(null); setXpLogs(null)
    try {
      const d = await api<Dash>('/api/dashboard')
      setDash(d)
      await loadXpLog()
      await loadDevices()
      await refreshMe()
    } catch (e) {
      setError((e as Error).message)
    }
  }, [loadXpLog, loadDevices, refreshMe])

  useEffect(() => { loadAll() }, [loadAll])
  useEffect(() => { prefetchMotion() }, [])

  const checkin = async () => {
    setCheckinBusy(true)
    try {
      const r = await api<{ already: boolean; gain: number }>('/api/checkin', { method: 'POST' })
      if (!r.already) {
        await refreshMe()
        await loadXpLog()
        if (!prefersReducedMotion()) setGains(list => [...list, { id: Date.now(), amount: r.gain }])
      } else toast('今天已经签到过了')
    } catch (e) {
      toast((e as Error).message)
    }
    setCheckinBusy(false)
  }

  const kick = async (id: string) => {
    try {
      await api(`/api/sessions?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      toast('已踢下线')
      await loadDevices()
    } catch (e) {
      toast((e as Error).message)
    }
  }

  if (error) {
    return (
      <Container>
        <PageHead title="仪表盘" description="签到、经验、在线与站内动态" />
        <ErrorBox message={error} onRetry={loadAll} />
      </Container>
    )
  }

  const today = todayStr()
  const done = !!me && me.checkInDate === today

  return (
    <Container>
      <PageHead title="仪表盘" description="签到、经验、在线与站内动态" />

      <div className="grid grid-cols-3 gap-[18px] max-md:grid-cols-1">
        {!dash ? [0, 1, 2].map(i => (
          <div key={i} className="rounded-lg border border-border bg-card p-5">
            <Skeleton className="h-3 w-[48%]" />
            <Skeleton className="mt-3 h-8 w-[62%]" />
          </div>
        )) : (
          <>
            <Stat label="注册用户" value={dash.totalUsers} accent />
            <Stat label="当前在线" value={dash.onlineUsers} />
            <div className="relative">
              <Stat label="我的经验" value={me?.xp ?? 0} />
              {gains.map(g => (
                <GainChip key={g.id} amount={g.amount} onDone={() => setGains(list => list.filter(x => x.id !== g.id))} />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-[18px] max-md:grid-cols-1">
        <Card>
          <CardTitle>每日签到</CardTitle>
          <div className="text-[26px] font-bold">
            Lv.<Num value={me?.level ?? 1} duration={360} />{' '}
            {(me?.streak ?? 0) > 1 && <Badge variant="gold" className="animate-[badge-pop_.18s_ease] align-middle text-[11px]">连续 {me!.streak} 天</Badge>}
          </div>
          {me ? <LevelBar user={me} /> : <Skeleton className="mt-2 h-[7px] w-full" />}
          <Button variant="primary" className="mt-4" onClick={checkin} disabled={done || checkinBusy}>
            <Icon name={done ? 'check' : 'zap'} size={15} />
            <span>{checkinBusy ? '签到中…' : done ? '今天已签到' : '签到 +40 XP'}</span>
          </Button>
          <div className="mt-[3px] text-xs text-muted-foreground">
            {done ? '明天再来，连续签到奖励更高' : '连续签到每天额外 +10 XP，最多 +70'}
          </div>
        </Card>

        <Card>
          <CardTitle>最近记录</CardTitle>
          <div className="text-[12.5px] text-muted-foreground">签到、首填资料、资料申请通过都会记录在这里。</div>
          <ul className="mt-4">
            {!xpLogs ? [0, 1, 2].map(i => <SkeletonRow key={i} />)
              : xpLogs.length === 0 ? <li className="py-3 text-[13px] text-muted-foreground">还没有经验记录，去签个到吧</li>
              : xpLogs.map((l, i) => (
                <li key={i} className="flex items-center justify-between gap-2.5 border-b border-line-soft py-[13px] last:border-0">
                  <div>
                    <div className="font-semibold">{l.reason}</div>
                    <div className="text-[13px] text-muted-foreground">{fmtDateTime(l.createdAt)}</div>
                  </div>
                  <span className="whitespace-nowrap text-[13px] font-semibold text-primary">+{l.amount} XP</span>
                </li>
              ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-4">
        <CardTitle className="flex items-center gap-2">
          当前在线
          {dash && dash.onlineUsers > 0 && <Badge className="align-middle">{dash.onlineUsers} 人</Badge>}
        </CardTitle>
        <div className="flex flex-wrap gap-3">
          {!dash ? [0, 1, 2, 3].map(i => <Skeleton key={i} className="h-[42px] w-28 rounded-full" />)
            : dash.onlineList.length === 0 ? <div className="w-full py-2 text-center text-[13px] text-muted-foreground">暂时没人在线</div>
            : dash.onlineList.map(u => (
              <Link key={u.id} to={`/profile?id=${encodeURIComponent(u.id)}`} className="inline-flex items-center gap-2 rounded-full border border-border bg-card py-[7px] pl-[7px] pr-[13px] text-[13px] transition-[transform,border-color,box-shadow] hover:-translate-y-px hover:border-red-line hover:shadow-md">
                <Avatar user={u} size={26} />
                <span className="font-semibold">{u.nickname}</span>
                <span className="size-[7px] rounded-full bg-green ring-2 ring-green-soft" />
              </Link>
            ))}
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-2 gap-[18px] max-md:grid-cols-1">
        <Card>
          <CardTitle>登录记录</CardTitle>
          <div className="text-[12.5px] text-muted-foreground">最近登录的设备，可随时踢下线。</div>
          <ul className="mt-4">
            {!devices ? [0, 1].map(i => <SkeletonRow key={i} />)
              : devices.length === 0 ? <li className="py-3 text-[13px] text-muted-foreground">暂无登录记录</li>
              : devices.map(s => (
                <li key={s.id} className="flex items-center justify-between gap-2.5 border-b border-line-soft py-[13px] last:border-0">
                  <div className="min-w-0">
                    <div className="font-semibold">
                      {s.device || '未知设备'}
                      {s.current && <Badge className="ml-1.5 align-middle">当前设备</Badge>}
                    </div>
                    <div className="text-[13px] text-muted-foreground">{s.ip || '—'} · {fmtDateTime(s.createdAt)}</div>
                  </div>
                  {!s.current && <Button size="sm" variant="ghost" onClick={() => kick(s.id)}>踢下线</Button>}
                </li>
              ))}
          </ul>
        </Card>

        <div className="grid gap-[18px]">
          <Card>
            <CardTitle>最近加入</CardTitle>
            <ul>
              {!dash ? [0, 1].map(i => <SkeletonRow key={i} />)
                : dash.recentUsers.length === 0 ? <li className="py-3 text-[13px] text-muted-foreground">暂无用户</li>
                : dash.recentUsers.map((u, i) => (
                  <li key={i} className="flex items-center gap-2.5 border-b border-line-soft py-[13px] last:border-0">
                    <Avatar user={u} size={34} />
                    <div>
                      <div className="font-semibold">{u.nickname}</div>
                      <div className="text-[13px] text-muted-foreground">@{u.handle || u.username}</div>
                    </div>
                  </li>
                ))}
            </ul>
          </Card>

          <Card>
            <CardTitle>站内通知</CardTitle>
            <ul>
              {!dash ? [0, 1].map(i => <SkeletonRow key={i} />)
                : dash.notices.length === 0 ? <li className="py-3 text-[13px] text-muted-foreground">暂无通知</li>
                : dash.notices.map((n, i) => (
                  <li key={i} className="border-b border-line-soft py-[13px] last:border-0">
                    <div className="font-semibold">
                      {n.title}
                      <span className="float-right text-xs text-faint">{fmtDate(n.createdAt)}</span>
                    </div>
                    <div className="text-[13px] text-muted-foreground">{n.body}</div>
                  </li>
                ))}
            </ul>
          </Card>
        </div>
      </div>
    </Container>
  )
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-card px-[22px] py-5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <Num value={value} duration={620} className={`mt-1 block text-[32px] font-bold leading-tight tracking-[-1px] max-sm:text-[26px] ${accent ? 'text-primary' : ''}`} />
    </div>
  )
}

function SkeletonRow() {
  return (
    <li className="flex items-center gap-2.5 py-[13px]">
      <Skeleton className="size-[30px] rounded-full" />
      <div className="flex-1">
        <Skeleton className="h-3.5 w-[38%]" />
        <Skeleton className="mt-2 h-3 w-[61%]" />
      </div>
    </li>
  )
}
