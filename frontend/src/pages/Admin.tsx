import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useAuth, type Me } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { fmtDate, fmtDateTime } from '@/lib/format'
import { Container } from '@/components/AppShell'
import { EmptyBox, ErrorBox, Field, PageHead } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/components/confirm'

const FIELD_LABELS: Record<string, string> = { studentNo: '学号', realName: '真实姓名', gradYear: '毕业届', className: '班级', campus: '分校' }
const STATUS_TEXT: Record<string, string> = { pending: '待审核', approved: '已通过', rejected: '已驳回' }
const STATUS_VARIANT: Record<string, 'warn' | 'green' | 'red'> = { pending: 'warn', approved: 'green', rejected: 'red' }

interface ChangeReq { id: string; username: string; field: string; oldValue?: string; newValue: string; reason?: string; reviewNote?: string; status: string; createdAt: string }
interface Notice { title: string; body: string; createdAt: string }

export default function Admin() {
  useTitle('管理')
  const { me } = useAuth()
  const confirm = useConfirm()
  const [users, setUsers] = useState<Me[] | null>(null)
  const [reqs, setReqs] = useState<ChangeReq[] | null>(null)
  const [notices, setNotices] = useState<Notice[] | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [reviewing, setReviewing] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [loadError, setLoadError] = useState('')

  const loadReqs = useCallback(async () => {
    try { setReqs(await api<ChangeReq[]>('/api/admin/change-requests')) } catch (e) { toast((e as Error).message) }
  }, [])
  const loadNotices = useCallback(async () => {
    try { setNotices(await api<Notice[]>('/api/notices')) } catch (e) { toast((e as Error).message) }
  }, [])

  const loadAll = useCallback(async () => {
    setLoadError('')
    setUsers(null); setReqs(null); setNotices(null)
    try {
      const all: Me[] = []
      for (let p = 1; ; p++) {
        const d = await api<{ list: Me[]; pages: number }>(`/api/users?page=${p}&size=50`)
        all.push(...d.list)
        if (p >= d.pages) break
      }
      setUsers(all)
      await Promise.all([loadReqs(), loadNotices()])
    } catch (e) {
      setLoadError((e as Error).message)
    }
  }, [loadReqs, loadNotices])

  useEffect(() => {
    if (me?.role === 'admin') loadAll()
  }, [me?.role, loadAll])

  if (me && me.role !== 'admin') {
    return (
      <Container>
        <PageHead title="管理" description="站点管理概览" />
        <Card className="text-[13px] text-muted-foreground">需要教职工权限。</Card>
      </Container>
    )
  }

  const publish = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !body.trim()) return
    setPublishing(true)
    try {
      await api('/api/notices', { method: 'POST', json: { title: title.trim(), body: body.trim() } })
      setTitle(''); setBody('')
      toast('通知已发布')
      await loadNotices()
    } catch (err) { toast((err as Error).message) }
    setPublishing(false)
  }

  const review = async (r: ChangeReq, action: 'approve' | 'reject') => {
    if (action === 'reject') {
      const ok = await confirm({
        title: '驳回这条修改申请？',
        body: '驳回后会通知申请人，对方可以补充理由后再次提交。',
        confirmText: '驳回申请',
        danger: true,
      })
      if (!ok) return
    }
    setReviewing(r.id + action)
    try {
      await api('/api/admin/change-requests/review', { method: 'POST', json: { id: r.id, action, note: (notes[r.id] || '').trim() } })
      toast(action === 'approve' ? '已通过申请' : '已驳回申请')
      await loadReqs()
    } catch (err) { toast((err as Error).message) }
    setReviewing('')
  }

  if (loadError) {
    return (
      <Container>
        <PageHead title="管理" description="站点管理概览" />
        <ErrorBox message={loadError} onRetry={loadAll} />
      </Container>
    )
  }

  const pending = (reqs || []).filter(r => r.status === 'pending').length
  const onlineCount = (users || []).filter(u => u.online).length

  return (
    <Container>
      <PageHead title="管理" description="站点管理概览" />

      <div className="grid grid-cols-3 gap-[18px] max-md:grid-cols-1">
        {!users ? [0, 1, 2].map(i => (
          <div key={i} className="rounded-lg border border-border bg-card p-5"><Skeleton className="h-3 w-[48%]" /><Skeleton className="mt-3 h-8 w-[62%]" /></div>
        )) : (
          <>
            <Stat label="用户总数" value={users.length} accent />
            <Stat label="在线" value={onlineCount} />
            <Stat label="管理员" value={users.filter(u => u.role === 'admin').length} />
          </>
        )}
      </div>

      <Card className="mt-4">
        <CardTitle>发布站内通知</CardTitle>
        <form onSubmit={publish}>
          <Field label="标题" htmlFor="noticeTitle">
            <Input id="noticeTitle" maxLength={60} placeholder="例如：银杏季活动开始" value={title} onChange={e => setTitle(e.target.value)} required />
          </Field>
          <Field label="正文" htmlFor="noticeBody">
            <Textarea id="noticeBody" maxLength={500} placeholder="通知内容" value={body} onChange={e => setBody(e.target.value)} required />
          </Field>
          <Button variant="primary" type="submit" disabled={publishing}>{publishing ? '发布中…' : '发布通知'}</Button>
        </form>
        <div className="my-5 flex items-center gap-3 text-xs text-faint">
          <span className="h-px flex-1 bg-border" />最近发布<span className="h-px flex-1 bg-border" />
        </div>
        <ul>
          {!notices ? [0, 1].map(i => (
            <li key={i} className="py-[13px]"><Skeleton className="h-3.5 w-[38%]" /><Skeleton className="mt-2 h-3 w-[61%]" /></li>
          )) : notices.length === 0 ? <li className="py-3 text-[13px] text-muted-foreground">暂无通知</li>
            : notices.slice(0, 5).map((n, i) => (
              <li key={i} className="border-b border-line-soft py-[13px] last:border-0">
                <div className="font-semibold">{n.title}<span className="float-right text-xs font-normal text-faint">{fmtDate(n.createdAt)}</span></div>
                <div className="text-[13px] text-muted-foreground">{n.body}</div>
              </li>
            ))}
        </ul>
      </Card>

      <Card className="mt-4">
        <CardTitle>工单处理</CardTitle>
        <div className="text-[12.5px] text-muted-foreground">查看并回复全校用户提交的问题反馈、功能建议与账号申诉。</div>
        <Button asChild size="sm" variant="primary" className="mt-4"><Link to="/ticket?all=1">前往工单</Link></Button>
      </Card>

      <Card className="mt-4">
        <CardTitle className="flex items-center gap-2">
          待审核的字段修改申请
          {pending > 0 && <Badge variant="red" className="align-middle">{pending} 待处理</Badge>}
        </CardTitle>
        {!reqs ? [0, 1].map(i => (
          <div key={i} className="py-3"><Skeleton className="h-3.5 w-[36%]" /><Skeleton className="mt-2 h-3 w-full" /><Skeleton className="mt-2 h-3 w-[61%]" /></div>
        )) : reqs.length === 0 ? <div className="py-2 text-[13px] text-muted-foreground">暂无申请</div>
          : reqs.map(r => (
            <div key={r.id} className="border-b border-border py-3 last:border-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold">
                  {r.username} 申请修改 {FIELD_LABELS[r.field] || r.field}{' '}
                  <Badge variant={STATUS_VARIANT[r.status] || 'default'}>{STATUS_TEXT[r.status] || r.status}</Badge>
                </div>
                <span className="text-[12.5px] text-muted-foreground">{fmtDateTime(r.createdAt)}</span>
              </div>
              <div className="text-[13px] text-muted-foreground">
                {r.oldValue || '（空）'} → <b className="text-foreground">{r.newValue}</b>
                {r.reason ? ` · 理由：${r.reason}` : ''}
              </div>
              {r.reviewNote && <div className="text-[13px] text-muted-foreground">审核备注：{r.reviewNote}</div>}
              {r.status === 'pending' && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Input className="max-w-[240px]" placeholder="审核备注（可选）" value={notes[r.id] || ''}
                    onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))} />
                  <Button size="sm" variant="primary" onClick={() => review(r, 'approve')} disabled={reviewing === r.id + 'approve'}>
                    {reviewing === r.id + 'approve' ? '处理中…' : '通过'}
                  </Button>
                  <Button size="sm" onClick={() => review(r, 'reject')} disabled={reviewing === r.id + 'reject'}>
                    {reviewing === r.id + 'reject' ? '处理中…' : '驳回'}
                  </Button>
                </div>
              )}
            </div>
          ))}
      </Card>

      <Card className="mt-4 overflow-x-auto">
        <CardTitle>全部用户</CardTitle>
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="py-2 font-normal">昵称</th><th className="font-normal">用户名</th><th className="font-normal">学号 / 届班</th><th className="font-normal">角色</th><th className="font-normal">状态</th>
            </tr>
          </thead>
          <tbody>
            {!users ? [0, 1, 2, 3, 4].map(i => (
              <tr key={i} className="border-t border-border">
                {[0, 1, 2, 3, 4].map(c => <td key={c} className="py-2.5"><Skeleton className="h-3 w-3/5" /></td>)}
              </tr>
            )) : users.map(u => (
              <tr key={u.id} className="border-t border-border">
                <td className="py-2">{u.nickname}</td>
                <td>{u.username}</td>
                <td>{u.studentNo ? `${u.studentNo} / ` : ''}{u.gradYear} / {u.className}</td>
                <td>{u.role === 'admin' ? <Badge variant="red">管理员</Badge> : '学生'}</td>
                <td>{u.online ? <Badge variant="green">在线</Badge> : <Badge variant="gray">离线</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </Container>
  )
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-card px-[22px] py-5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-[32px] font-bold leading-tight tracking-[-1px] max-sm:text-[26px] ${accent ? 'text-primary' : ''}`}>{value}</div>
    </div>
  )
}
