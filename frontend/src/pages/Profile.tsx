import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '@/lib/api'
import { useAuth, type Me } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { Container } from '@/components/AppShell'
import { Avatar, ErrorBox, LevelBar, Loading } from '@/components/bits'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { withBase } from '@/lib/base'

const SCHOOL_NAMES: Record<string, string> = { fdfz: '复旦附中' }
const schoolLabel = (id?: string) => (id ? SCHOOL_NAMES[id] || id : '')

export default function Profile() {
  useTitle('个人页')
  const { me } = useAuth()
  const [params] = useSearchParams()
  const [user, setUser] = useState<Me | null>(null)
  const [error, setError] = useState('')
  const id = params.get('id')

  useEffect(() => {
    if (!me) return
    if (!id || id === me.id) { setUser(me); return }
    setError(''); setUser(null)
    api<{ list: Me[] }>(`/api/users?id=${encodeURIComponent(id)}`)
      .then(d => setUser(d.list[0] || me))
      .catch(e => setError((e as Error).message))
  }, [id, me])

  if (error) return <Container><ErrorBox message={error} onRetry={() => location.reload()} /></Container>
  if (!user) return <Container><Loading /></Container>

  const own = user.id === me?.id
  const bannerURL = user.banner ? withBase(`/uploads/${encodeURIComponent(user.banner)}`) : ''

  return (
    <Container>
      <Card className="overflow-hidden p-0">
        <div
          className={`relative -mb-11 h-[200px] rounded-t-lg bg-cover bg-center max-sm:-mb-9 max-sm:h-[150px] ${bannerURL ? '' : 'banner-grad'}`}
          style={bannerURL ? { backgroundImage: `url('${bannerURL}')` } : undefined}
        />
        <div className="relative px-5 pb-5 max-sm:px-3.5 max-sm:pb-3.5">
          <div className="flex items-start gap-3">
            <Avatar user={user} size={84} className="rounded-[18px] border-3 border-card shadow-[0_2px_10px_rgba(16,24,40,.12)] max-sm:size-16 max-sm:rounded-[14px]" />
            <div className="flex-1">
              <h1 className="m-0 text-[22px] [text-shadow:0_1px_10px_rgba(0,0,0,.35)]" style={{ color: '#fff' }}>{user.nickname}</h1>
              <div className="text-[12.5px] [text-shadow:0_1px_8px_rgba(0,0,0,.35)]" style={{ color: 'rgba(255,255,255,.92)' }}>@{user.handle || user.username}</div>
              <p className="my-2.5 text-muted-foreground">{user.signature || '这个人很低调，什么也没写。'}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="red">Lv.{user.level}</Badge>
                {user.online ? <Badge variant="red">在线</Badge> : <Badge>离线</Badge>}
                {(user.streak ?? 0) > 1 && <Badge>连续签到 {user.streak} 天</Badge>}
                {user.schoolId && <Badge>{schoolLabel(user.schoolId)}</Badge>}
                {user.isRep && <Badge>试点负责人</Badge>}
              </div>
              <div className="mt-2 max-w-[320px]"><LevelBar user={user} /></div>
            </div>
            {own && <Button asChild size="sm"><Link to="/settings">编辑资料</Link></Button>}
          </div>

          <div className="my-5 flex items-center gap-3 text-xs text-faint">
            <span className="h-px flex-1 bg-border" /><span className="h-px flex-1 bg-border" />
          </div>

          <div className="grid grid-cols-2 gap-[18px] max-md:grid-cols-1">
            <Info label="用户名" value={user.username} />
            {user.schoolId
              ? <Info label="学校" value={schoolLabel(user.schoolId)} />
              : <Info label="学号" value={user.studentNo || '未绑定'} />}
            <Info label="真实姓名" value={user.realName || '未填写'} />
            <Info label="毕业届" value={user.gradYear || '未填写'} />
            <Info label="班级" value={user.className || '未填写'} />
            <Info label="分校" value={user.campus || '未填写'} />
            <Info label="经验值" value={`${user.xp} XP`} />
          </div>
        </div>
      </Card>
    </Container>
  )
}

function Info({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <div className="text-[12.5px] text-muted-foreground">{label}</div>
      <div className="break-words">{value}</div>
    </div>
  )
}
