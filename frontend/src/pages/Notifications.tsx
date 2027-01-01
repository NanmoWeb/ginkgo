import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { fmtDate } from '@/lib/format'
import { Container } from '@/components/AppShell'
import { EmptyBox, ErrorBox, PageHead } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Icon } from '@/lib/morph'

interface Notice { title: string; body: string; createdAt: string; read: boolean }
interface Resp { unread: number; list: Notice[] }

export default function Notifications() {
  useTitle('我的消息')
  const { refreshUnread } = useAuth()
  const [data, setData] = useState<Resp | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try {
      const d = await api<Resp>('/api/notifications')
      setData(d)
      await refreshUnread()
    } catch (e) {
      setError((e as Error).message)
    }
  }, [refreshUnread])

  useEffect(() => { load() }, [load])

  const readAll = async () => {
    setBusy(true)
    try {
      await api('/api/notifications', { method: 'POST' })
      await load()
      toast('已全部标为已读')
    } catch (e) {
      toast((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <Container>
      <PageHead title="我的消息" description="资料申请结果等个人通知" />
      <Card>
        {error ? <ErrorBox message={error} onRetry={load} /> : (
          <>
            <div className="flex items-center justify-between gap-2.5">
              <span className="text-[12.5px] text-muted-foreground">
                {data ? (data.unread > 0 ? `有 ${data.unread} 条未读` : '全部已读') : ''}
              </span>
              {data && data.unread > 0 && (
                <Button size="sm" onClick={readAll} disabled={busy}>
                  <Icon name="check" size={15} />{busy ? '处理中…' : '全部标为已读'}
                </Button>
              )}
            </div>
            <ul className="mt-4">
              {!data ? [0, 1, 2, 3].map(i => (
                <li key={i} className="flex items-center gap-2.5 border-b border-line-soft py-[13px]">
                  <Skeleton className="size-[30px] rounded-full" />
                  <div className="flex-1"><Skeleton className="h-3.5 w-[38%]" /><Skeleton className="mt-2 h-3 w-[61%]" /></div>
                </li>
              )) : data.list.length === 0 ? (
                <li><EmptyBox title="还没有个人消息">资料申请结果、管理员回复会出现在这里。</EmptyBox></li>
              ) : data.list.map((n, i) => (
                <li key={i} className="border-b border-line-soft py-[13px] last:border-0">
                  <div className={`font-semibold ${n.read ? '' : 'text-primary'}`}>
                    {!n.read && <span className="mr-[7px] inline-block size-1.5 rounded-full bg-primary align-middle" />}
                    {n.title}
                    <span className="float-right text-xs font-normal text-faint">{fmtDate(n.createdAt)}</span>
                  </div>
                  <div className="text-[13px] text-muted-foreground">{n.body}</div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </Container>
  )
}
