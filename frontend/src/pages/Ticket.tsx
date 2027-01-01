import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useAuth, type Me } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { fmtDateTime, timeAgo } from '@/lib/format'
import { Container } from '@/components/AppShell'
import { Avatar, EmptyBox, ErrorBox, Field, Loading, PageHead } from '@/components/bits'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Modal } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { withBase } from '@/lib/base'

const CATEGORIES: Record<string, string> = {
  feedback: '问题反馈', suggestion: '功能建议', appeal: '账号申诉', report: '举报', other: '其他',
}
const CAT_DESC: Record<string, string> = {
  feedback: '报告使用南苑银杏时遇到的问题',
  suggestion: '提出希望新增或改进的功能',
  appeal: '账号被封禁或身份信息需要核对时提交',
  report: '举报违规用户或内容',
  other: '不属于以上分类的其他问题',
}
const EVENT_LABEL: Record<string, string> = { closed: '关闭了工单', reopened: '重新打开了工单', locked: '锁定了工单', unlocked: '解锁了工单' }
const STATUS_TONE: Record<string, 'default' | 'red' | 'gray'> = { closed: 'default', locked: 'gray', open: 'red' }
const STATUS_TEXT: Record<string, string> = { closed: '已关闭', locked: '已锁定', open: '进行中' }

interface Reply { author: string; role?: string; content: string; createdAt: string }
interface Ev { actor?: string; action: string; createdAt: string }
interface Ticket {
  id: string; username: string; category: string; status: string; content: string
  createdAt: string; updatedAt?: string; replies?: Reply[]; events?: Ev[]
}
interface ListResp { list: Ticket[]; total: number }

function titleOf(t: Ticket) {
  const first = (t.content || '').split('\n').find(x => x.trim()) || '工单'
  return first.length > 48 ? first.slice(0, 48) + '…' : first
}

export default function Ticket() {
  useTitle('工单 · 支持与反馈')
  const { me, loading: authLoading } = useAuth()
  const [params, setParams] = useSearchParams()
  const isAdmin = me?.role === 'admin'
  const [showAll, setShowAll] = useState(params.get('all') === '1')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [resp, setResp] = useState<ListResp | null>(null)
  const [error, setError] = useState('')
  const timer = useRef<number | undefined>(undefined)

  // 新建工单
  const [newOpen, setNewOpen] = useState(false)
  const [newCategory, setNewCategory] = useState('feedback')
  const [newContent, setNewContent] = useState('')
  const [creating, setCreating] = useState(false)
  // 从个人空间「举报该用户」跳来时预填分类与内容
  useEffect(() => {
    const c = params.get('category'), body = params.get('content')
    if (c || body) {
      if (c) setNewCategory(c)
      if (body) setNewContent(body)
      setNewOpen(true)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // 详情
  const [detail, setDetail] = useState<Ticket | null>(null)
  const [reply, setReply] = useState('')
  const [acting, setActing] = useState('')

  const load = useCallback(async (skel = false) => {
    if (skel) setResp(null)
    setError('')
    const p = new URLSearchParams()
    p.set('page', String(page)); p.set('size', '12')
    if (showAll && isAdmin) p.set('all', '1')
    if (status) p.set('status', status)
    if (category) p.set('category', category)
    if (q.trim()) p.set('q', q.trim())
    try {
      setResp(await api<ListResp>(`/api/tickets?${p.toString()}`))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [page, showAll, isAdmin, status, category, q])

  useEffect(() => {
    if (!me) return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => load(true), 220)
    return () => window.clearTimeout(timer.current)
  }, [load, me])

  if (authLoading) return <Container><Loading /></Container>

  if (!me) {
    return (
      <Container>
        <div className="mx-auto my-12 max-w-[460px] rounded-xl border border-border bg-card px-8 py-9 text-center shadow-[0_4px_12px_rgba(16,24,40,.06)]">
          <img src={withBase('/assets/nanmo-crest.svg')} alt="" className="mx-auto mb-3 h-11 w-11" />
          <h1 className="m-0 mb-2 text-xl font-bold">工单与支持</h1>
          <p className="m-0 mb-[22px] text-[13px] leading-[1.7] text-muted-foreground">登录后可以提交问题反馈、功能建议、举报与账号申诉，并跟踪处理进度。</p>
          <div className="flex flex-col gap-2.5">
            <Button asChild variant="primary"><Link to={`/login?next=${encodeURIComponent('/ticket')}`}>登录后提交工单</Link></Button>
            <Button asChild><Link to="/login">前往南苑银杏登录</Link></Button>
          </div>
        </div>
      </Container>
    )
  }

  const openDetail = async (id: string) => {
    try {
      const t = await api<Ticket>(`/api/tickets?id=${encodeURIComponent(id)}`)
      setDetail(t); setReply('')
    } catch (e) { toast((e as Error).message) }
  }

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newContent.trim()) return
    setCreating(true)
    try {
      await api('/api/tickets', { method: 'POST', json: { category: newCategory, content: newContent.trim() } })
      setNewOpen(false); setNewContent(''); toast('工单已提交')
      setPage(1)
      await load(true)
    } catch (err) { toast((err as Error).message) }
    setCreating(false)
  }

  const sendReply = async () => {
    if (!detail) return
    if (!reply.trim()) { toast('先写点内容'); return }
    setActing('reply')
    try {
      await api('/api/tickets/reply', { method: 'POST', json: { id: detail.id, content: reply.trim() } })
      toast('回复已发送')
      await load()
      await openDetail(detail.id)
    } catch (e) { toast((e as Error).message) }
    setActing('')
  }

  const changeStatus = async (next: string) => {
    if (!detail) return
    setActing(next)
    try {
      await api('/api/tickets/status', { method: 'POST', json: { id: detail.id, status: next } })
      toast({ closed: '已关闭', locked: '已锁定', open: '已重新打开' }[next] || '已更新')
      await load()
      await openDetail(detail.id)
    } catch (e) { toast((e as Error).message) }
    setActing('')
  }

  const switchScope = (all: boolean) => {
    setShowAll(all); setPage(1)
    if (all) setParams({ all: '1' }); else setParams({})
  }

  const total = resp?.total || 0
  const pages = Math.max(1, Math.ceil(total / 12))

  return (
    <Container>
      <PageHead
        title="支持与反馈"
        description="问题反馈、功能建议、举报与账号申诉，管理员会在这里回复你。"
        actions={<Button variant="primary" size="sm" onClick={() => { setNewCategory('feedback'); setNewContent(''); setNewOpen(true) }}>新建工单</Button>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-3">
        {isAdmin && (
          <div className="inline-flex gap-1 rounded-md bg-secondary p-[3px]">
            {([['mine', '我的工单', false], ['all', '全部工单', true]] as const).map(([k, label, all]) => (
              <button key={k} type="button" onClick={() => switchScope(all)}
                className={cn('cursor-pointer rounded-sm px-3 py-[5px] text-[13px]', (showAll === all) ? 'bg-card font-semibold text-foreground shadow-[0_1px_2px_rgba(16,24,40,.03)]' : 'text-muted-foreground')}>
                {label}
              </button>
            ))}
          </div>
        )}
        <Input type="search" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} placeholder="搜索标题、内容或编号…" className="max-w-[280px] flex-1" />
        <Select value={category} onChange={e => { setCategory(e.target.value); setPage(1) }}>
          <option value="">全部类型</option>
          {Object.entries(CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        <Select value={status} onChange={e => { setStatus(e.target.value); setPage(1) }}>
          <option value="">全部状态</option>
          <option value="open">进行中</option>
          <option value="closed">已关闭</option>
          <option value="locked">已锁定</option>
        </Select>
        <Button size="sm" onClick={() => { setQ(''); setCategory(''); setStatus(''); setPage(1) }}>重置</Button>
      </div>

      {error ? <ErrorBox message={error} onRetry={() => load(true)} /> : !resp ? (
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-4">
              <Skeleton className="h-5 w-24 rounded-full" /><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      ) : resp.list.length === 0 ? (
        <EmptyBox title="暂无工单" action={<Button size="sm" variant="primary" onClick={() => setNewOpen(true)}>新建工单</Button>}>
          {page > 1 ? '这一页没有内容，返回上一页看看。' : '没有找到匹配的工单，试试调整筛选条件或提交第一个工单。'}
        </EmptyBox>
      ) : (
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          {resp.list.map(t => (
            <button key={t.id} type="button" onClick={() => openDetail(t.id)}
              className="flex w-full cursor-pointer flex-col gap-2.5 rounded-xl border border-border bg-card px-[18px] py-4 text-left font-inherit shadow-[0_1px_2px_rgba(16,24,40,.03)] transition-all hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md max-sm:p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge>{CATEGORIES[t.category] || '其他'}</Badge>
                <Badge variant={STATUS_TONE[t.status] || 'default'}>{STATUS_TEXT[t.status] || t.status}</Badge>
                <span className="ml-auto text-xs text-faint">{timeAgo(t.updatedAt || t.createdAt)}</span>
              </div>
              <div className="line-clamp-2 text-sm font-semibold leading-[1.45]">{titleOf(t)}</div>
              <div className="text-xs text-muted-foreground">#{t.id}{(t.replies || []).length ? ` · ${(t.replies || []).length} 条消息` : ''}</div>
              <div className="flex items-center gap-1.5 border-t border-line-soft pt-2.5 text-[11.5px] text-muted-foreground">
                {showAll && isAdmin && <><span>{t.username}</span><span>·</span></>}
                <span>最后活动于 {fmtDateTime(t.updatedAt || t.createdAt)}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {total > 0 && (
        <div className="mt-[18px] flex items-center justify-center gap-2.5 text-[13px] text-muted-foreground">
          <Button size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一页</Button>
          <span>第 {page} / {pages} 页 · 共 {total} 条</span>
          <Button size="sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>下一页</Button>
        </div>
      )}

      {/* 新建工单 */}
      <Modal
        open={newOpen}
        onOpenChange={setNewOpen}
        title="新建工单"
        className="max-w-[480px]"
        footer={
          <>
            <Button size="sm" onClick={() => setNewOpen(false)}>取消</Button>
            <Button size="sm" variant="primary" type="submit" form="ticketForm" disabled={creating}>{creating ? '提交中…' : '提交工单'}</Button>
          </>
        }
      >
        <form id="ticketForm" onSubmit={createTicket}>
          <Field label="分类">
            <Select className="w-full" value={newCategory} onChange={e => setNewCategory(e.target.value)}>
              {Object.entries(CATEGORIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <div className="-mt-1 mb-3 text-[12.5px] text-muted-foreground">{CAT_DESC[newCategory]}</div>
          <Field label="内容">
            <Textarea maxLength={1000} required value={newContent} onChange={e => setNewContent(e.target.value)} placeholder="把遇到的问题或建议写清楚，方便我们处理" />
          </Field>
          <div className="-mt-1 text-[12.5px] text-muted-foreground">提交后可在工单详情中继续补充信息，管理员回复会显示在时间线中。</div>
        </form>
      </Modal>

      {/* 工单详情 */}
      <Modal
        open={!!detail}
        onOpenChange={v => { if (!v) setDetail(null) }}
        title={detail ? <>{CATEGORIES[detail.category] || '其他'} <Badge variant={STATUS_TONE[detail.status] || 'default'} className="align-middle">{STATUS_TEXT[detail.status] || detail.status}</Badge></> : ''}
        footer={detail && <DetailFooter t={detail} isAdmin={isAdmin} reply={reply} setReply={setReply} acting={acting} onReply={sendReply} onStatus={changeStatus} />}
      >
        {detail && (
          <div>
            <MsgCard who={`#${detail.id} · ${detail.username}`} time={fmtDateTime(detail.createdAt)} body={detail.content} first />
            {(detail.replies || []).map((r, i) => (
              <MsgCard key={i} who={<>{r.author}{r.role === 'admin' && <Badge variant="red" className="ml-1 align-middle">管理员</Badge>}</>} time={fmtDateTime(r.createdAt)} body={r.content} />
            ))}
            {(detail.events || []).length > 1 && (
              <div className="mt-2.5">
                {(detail.events || []).slice(1).map((ev, i) => (
                  <div key={i} className="flex items-center gap-2 py-1 text-[11.5px] text-faint">
                    <span className="size-1.5 rounded-full bg-border" />
                    <span>{ev.actor || '系统'} {EVENT_LABEL[ev.action] || ev.action}</span>
                    <span className="ml-auto whitespace-nowrap">{fmtDateTime(ev.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>
    </Container>
  )
}

function MsgCard({ who, time, body, first }: { who: React.ReactNode; time: string; body: string; first?: boolean }) {
  return (
    <div className={cn('mt-2.5 rounded-lg border border-border bg-secondary px-3.5 py-3', first && 'mt-0')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">{who}</span>
        <span className="whitespace-nowrap text-[11px] text-faint">{time}</span>
      </div>
      <div className="mt-1.5 whitespace-pre-wrap break-words">{body}</div>
    </div>
  )
}

function DetailFooter({ t, isAdmin, reply, setReply, acting, onReply, onStatus }: {
  t: Ticket; isAdmin: boolean; reply: string; setReply: (v: string) => void; acting: string
  onReply: () => void; onStatus: (s: string) => void
}) {
  const input = (ph: string) => (
    <>
      <Input className="min-w-0 flex-1" placeholder={ph} maxLength={1000} value={reply}
        onChange={e => setReply(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onReply() } }} />
      <Button size="sm" variant="primary" onClick={onReply} disabled={acting === 'reply'}>{acting === 'reply' ? '发送中…' : '回复'}</Button>
    </>
  )
  if (t.status === 'open') {
    return (
      <div className="flex w-full flex-wrap items-center gap-2">
        {input('补充说明或回复…')}
        <Button size="sm" onClick={() => onStatus('closed')} disabled={acting === 'closed'}>{acting === 'closed' ? '处理中…' : '关闭'}</Button>
        {isAdmin && <Button size="sm" onClick={() => onStatus('locked')} disabled={acting === 'locked'}>{acting === 'locked' ? '处理中…' : '锁定'}</Button>}
      </div>
    )
  }
  if (t.status === 'locked') {
    return isAdmin ? (
      <div className="flex w-full flex-wrap items-center gap-2">
        {input('管理员回复…')}
        <Button size="sm" onClick={() => onStatus('open')} disabled={acting === 'open'}>{acting === 'open' ? '处理中…' : '解锁'}</Button>
      </div>
    ) : <div className="w-full text-[12.5px] text-muted-foreground">工单已锁定，只有管理员可以继续回复</div>
  }
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <div className="flex-1 text-[12.5px] text-muted-foreground">工单已关闭，重新打开后可以继续回复</div>
      <Button size="sm" onClick={() => onStatus('open')} disabled={acting === 'open'}>{acting === 'open' ? '处理中…' : '重新打开'}</Button>
    </div>
  )
}
