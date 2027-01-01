import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '@/lib/api'
import { useAuth, type Me } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { Container } from '@/components/AppShell'
import { Avatar, EmptyBox, ErrorBox, PageHead } from '@/components/bits'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Icon } from '@/lib/morph'
import { UserSearch, highlightParts, queryWords } from '@/lib/search'
import { timeAgo, fmtDate } from '@/lib/format'

const CHIPS = [
  { key: 'all', label: '全部' },
  { key: 'online', label: '在线' },
  { key: 'sameGrade', label: '同届' },
  { key: 'sameClass', label: '同班' },
  { key: 'campus', label: '同校区' },
] as const

type Chip = typeof CHIPS[number]['key']

function Hit({ text, words }: { text: string; words: string[] }) {
  return <>{highlightParts(text, words).map((p, i) => p.hit ? <mark key={i} className="hit">{p.text}</mark> : <span key={i}>{p.text}</span>)}</>
}

function lvPct(u: Me) {
  const span = (u.levelTarget || 0) - (u.levelStart || 0)
  return span > 0 ? Math.min(100, Math.round(((u.xp - (u.levelStart || 0)) / span) * 100)) : 100
}

function relation(u: Me, me: Me | null) {
  if (!me || u.id === me.id) return null
  if (me.className && u.className === me.className) return 'class'
  if (me.gradYear && u.gradYear === me.gradYear) return 'grade'
  return null
}

function isNew(u: Me) {
  if (!u.createdAt) return false
  const t = new Date(u.createdAt).getTime()
  return !isNaN(t) && Date.now() - t < 30 * 86400 * 1000
}

export default function Users() {
  useTitle('用户广场')
  const { me } = useAuth()
  const [params, setParams] = useSearchParams()
  const [users, setUsers] = useState<Me[]>([])
  const [searcher, setSearcher] = useState<UserSearch | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const inputRef = useRef<HTMLInputElement>(null)

  const q = params.get('q') || ''
  const chip = (params.get('chip') || 'all') as Chip
  const sort = params.get('sort') || 'latest'
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [draft, setDraft] = useState(q)

  const patch = useCallback((next: Record<string, string | null>, replace = false) => {
    setParams(prev => {
      const p = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(next)) {
        if (v === null || v === '' || v === 'all' || (k === 'page' && v === '1')) p.delete(k)
        else p.set(k, v)
      }
      return p
    }, { replace })
  }, [setParams])

  // 搜索输入防抖写进 URL，刷新和分享条件不丢
  useEffect(() => {
    if (draft === q) return
    const t = window.setTimeout(() => patch({ q: draft.trim(), page: null }, true), 120)
    return () => window.clearTimeout(t)
  }, [draft, q, patch])

  // / 聚焦搜索，Esc 清空（不打断其他输入框）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        inputRef.current?.focus()
      } else if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        setDraft('')
        patch({ q: null, page: null })
        inputRef.current?.blur()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [patch])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const d = await api<{ list: Me[] }>('/api/directory')
      setUsers(d.list || [])
      setSearcher(new UserSearch(d.list || [], me?.role === 'admin' || me?.role === 'teacher'))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [me?.role])

  useEffect(() => { load() }, [load])

  const words = useMemo(() => queryWords(q), [q])
  const onlineCount = useMemo(() => users.filter(u => u.online).length, [users])

  const filtered = useMemo(() => {
    let list: Me[]
    const ranked = searcher?.search(q)
    if (ranked) {
      const byID = new Map(users.map(u => [u.id, u]))
      list = ranked.map(id => byID.get(id)).filter((u): u is Me => !!u)
    } else {
      list = [...users].sort((a, b) => {
        if (sort === 'level') return (b.xp || 0) - (a.xp || 0) || (a.createdAt || '').localeCompare(b.createdAt || '')
        if (sort === 'active') return (b.lastSeen || '').localeCompare(a.lastSeen || '') || (b.xp || 0) - (a.xp || 0)
        return (b.createdAt || '').localeCompare(a.createdAt || '')
      })
    }
    if (chip === 'online') list = list.filter(u => u.online)
    if (chip === 'sameGrade' && me?.gradYear) list = list.filter(u => u.gradYear === me.gradYear)
    if (chip === 'sameClass' && me?.className) list = list.filter(u => u.className === me.className)
    if (chip === 'campus' && me?.campus) list = list.filter(u => u.campus === me.campus)
    return list
  }, [users, searcher, q, chip, sort, me])

  const size = 12
  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const cur = Math.min(page, pages)
  const items = filtered.slice((cur - 1) * size, cur * size)

  return (
    <Container>
      <div className="sq-shell">
        <PageHead title="用户广场" description="按学号建档的成员，可查看公开资料" />

        <div className="sq-stats">
          <span><b>{users.length}</b> 位成员</span>
          <span><b style={{ color: 'var(--green-ink)' }}>{onlineCount}</b> 人在线</span>
          <span style={{ color: 'var(--faint)' }}>{q ? '按相关度排序' : '按最新加入排序'}</span>
        </div>

        <div className="sq-search">
          <Icon name="search" size={16} className="shrink-0 text-faint" />
          <input
            ref={inputRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder="搜昵称、@handle、签名、班级，支持空格分词"
            aria-label="搜索用户"
          />
          {draft ? (
            <button type="button" aria-label="清空搜索" onClick={() => { setDraft(''); patch({ q: null, page: null }); inputRef.current?.focus() }}
              className="cursor-pointer rounded-sm p-1 text-faint hover:text-foreground">
              <Icon name="x" size={15} />
            </button>
          ) : <kbd>/</kbd>}
        </div>

        {q.trim() && (
          <div className="sq-tokens">
            <span>分词匹配</span>
            {words.map(w => <span key={w}><Hit text={w} words={words} /></span>)}
            <span>找到 {filtered.length} 人</span>
          </div>
        )}

        <div className="sq-chips">
          {CHIPS.map(c => (
            <button key={c.key} type="button" className={`sq-chip ${chip === c.key ? 'on' : ''}`}
              onClick={() => patch({ chip: c.key === 'all' ? null : c.key, page: null })}>
              {c.label}
            </button>
          ))}
          <select
            aria-label="排序方式"
            value={sort}
            onChange={e => patch({ sort: e.target.value === 'latest' ? null : e.target.value, page: null })}
            className="sq-chip ml-auto"
          >
            <option value="latest">最新加入</option>
            <option value="level">等级最高</option>
            <option value="active">最近活跃</option>
          </select>
        </div>

        {error ? <ErrorBox message={error} onRetry={load} /> : loading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(288px,1fr))] gap-3.5">
            {[0, 1, 2, 3, 4, 5].map(i => (
              <div key={i} className="h-[186px] animate-[ginkgo-skeleton_1.6s_ease-in-out_infinite] rounded-2xl border border-border bg-secondary" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyBox title={q ? '没有匹配的用户' : '没有符合条件的用户'}>
            {q ? '换个关键词，或按空格拆成更短的片段再试。' : '试试切换筛选条件。'}
            {q && <div className="mt-3"><Button size="sm" onClick={() => { setDraft(''); patch({ q: null }) }}>清空搜索</Button></div>}
          </EmptyBox>
        ) : (
          <div className="sq-grid">
            {items.map(u => {
              const rel = relation(u, me)
              const meta = [u.gradYear && `${u.gradYear} 届`, u.className, u.campus].filter(Boolean).join(' · ')
              const metaText = meta || (u.schoolId ? '外校试点' : '未填写班级')
              const active = u.online ? '在线' : u.lastSeen ? `${timeAgo(u.lastSeen)}活跃` : ''
              const fresh = isNew(u)
              return (
                <Link key={u.id} to={`/profile?id=${encodeURIComponent(u.id)}`} className="ucard">
                  <div className="ucard-top">
                    <div className="ucard-ava">
                      <Avatar user={u} size={56} />
                      {u.online && <span className="dot-on" />}
                    </div>
                    <div className="ucard-main">
                      <div className="ucard-name">
                        <span><Hit text={u.nickname || u.username} words={words} /></span>
                        {u.role === 'admin' && <Badge variant="gold" className="text-[10.5px]">管理员</Badge>}
                        {u.isRep && <Badge variant="gold" className="text-[10.5px]">试点负责人</Badge>}
                      </div>
                      <div className="ucard-handle"><Hit text={u.handle ? `@${u.handle}` : `@${u.username}`} words={words} /></div>
                      {u.signature && <div className="ucard-sig"><Hit text={u.signature} words={words} /></div>}
                    </div>
                  </div>

                  <div className="ucard-lv">
                    <b>Lv.{u.level}</b>
                    <span className="ucard-lvbar"><i style={{ width: `${lvPct(u)}%` }} /></span>
                    <span>{u.xp} XP</span>
                  </div>

                  <div className="ucard-meta">
                    <span><Hit text={metaText} words={words} /></span>
                    {rel === 'class' && <span className="rel-near">同班</span>}
                    {rel === 'grade' && <span className="rel-far">同届</span>}
                  </div>

                  <div className="ucard-foot">
                    <span>{u.following || 0} 关注 · {u.followers || 0} 粉丝</span>
                    <span style={{ color: u.online ? 'var(--green-ink)' : fresh ? 'var(--ginkgo)' : undefined }}>
                      {fresh ? `新成员 · ${fmtDate(u.createdAt)} 加入` : active}
                    </span>
                  </div>
                </Link>
              )
            })}
          </div>
        )}

        {pages > 1 && (
          <div className="mt-6 flex items-center justify-center gap-1.5">
            <Button size="sm" disabled={cur <= 1} onClick={() => patch({ page: String(cur - 1) })}>上一页</Button>
            {Array.from({ length: pages }, (_, i) => i + 1).map(n => (
              <button key={n} type="button" onClick={() => patch({ page: String(n) })}
                className={`h-8 min-w-8 cursor-pointer rounded-md px-2 text-[13px] ${n === cur ? 'bg-foreground font-medium text-background' : 'text-muted-foreground hover:bg-secondary'}`}>
                {n}
              </button>
            ))}
            <Button size="sm" disabled={cur >= pages} onClick={() => patch({ page: String(cur + 1) })}>下一页</Button>
          </div>
        )}
      </div>
    </Container>
  )
}
