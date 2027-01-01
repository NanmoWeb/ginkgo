import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { ssoConfig, type SsoConfig } from '@/lib/api'
import { useTitle } from '@/lib/hooks'
import { Container } from '@/components/AppShell'
import { Button } from '@/components/ui/button'
import { withBase } from '@/lib/base'

interface MaotiChar { c: string; d: string }

export default function Home() {
  useTitle('首页')
  const { me } = useAuth()
  const location = useLocation()
  const [sso, setSso] = useState<SsoConfig>({ enabled: false })
  const [intro, setIntro] = useState(false)
  const [closing, setClosing] = useState(false)
  const [chars, setChars] = useState<MaotiChar[]>([])
  const timers = useRef<number[]>([])

  useEffect(() => {
    if (!me) ssoConfig().then(setSso)
  }, [me])

  // 首次访问的毛笔过场：只播一次，?intro=1 可重看；reduced-motion 直接跳过
  useEffect(() => {
    setClosing(false)
    const KEY = 'ginkgo_intro_seen'
    let seen = false
    try { seen = localStorage.getItem(KEY) === '1' } catch { /* ignore */ }
    const force = new URLSearchParams(location.search).get('intro') === '1'
    if (seen && !force) return
    try { localStorage.setItem(KEY, '1') } catch { /* ignore */ }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const data = (window as unknown as { GINKGO_MAOTI?: MaotiChar[] }).GINKGO_MAOTI || []
    if (!data.length) return
    setChars(data)
    setIntro(true)

    let done = false
    const finish = () => {
      if (done) return
      done = true
      timers.current.forEach(clearTimeout)
      setIntro(false)
      if (force) history.replaceState(null, '', location.pathname)
    }
    timers.current = [
      window.setTimeout(() => setClosing(true), 3150),
      window.setTimeout(finish, 3650),
    ]
    const onKey = () => finish()
    document.addEventListener('keydown', onKey, { once: true })
    return () => {
      document.removeEventListener('keydown', onKey)
      timers.current.forEach(clearTimeout)
    }
  }, [location.search])

  const finishIntro = () => {
    if (!intro) return
    timers.current.forEach(clearTimeout)
    setIntro(false)
    if (new URLSearchParams(location.search).get('intro') === '1') history.replaceState(null, '', location.pathname)
  }

  const primaryHref = me ? '/dashboard' : sso.enabled ? (sso.authorizePath || '/api/sso/start') : '/login'
  const primaryLabel = me ? '进入仪表盘' : sso.enabled ? '使用南模学生 ID 登录' : '登录'

  return (
    <>
      {intro && (
        <button
          type="button"
          aria-label="跳过开场"
          className={`fixed inset-0 z-[100] grid place-items-center border-0 bg-card text-left transition-opacity duration-600 ${closing ? 'pointer-events-none opacity-0' : ''}`}
          onClick={finishIntro}
        >
          <div className={`text-center transition-all duration-300 ${closing ? 'scale-[1.04] opacity-0' : ''}`}>
            <div className="inline-flex items-center text-primary">
              {chars.map((ch, ci) => (
                <svg key={ci} viewBox="0 0 1024 1024" className="block h-[84px] w-[84px] overflow-visible max-sm:h-[66px] max-sm:w-[66px]" style={{ ['--d' as string]: `${(0.25 + ci * 0.62).toFixed(2)}s` }}>
                  <g transform="translate(0, 860) scale(1, -1)"><path d={ch.d} fill="currentColor" /></g>
                </svg>
              ))}
            </div>
            <div className="mx-auto mb-2.5 h-0.5 w-[120px] bg-primary" />
            <div className="text-[13px] tracking-[.35em] text-muted-foreground">Ginkgo</div>
            <div className="mt-3.5 text-[11px] tracking-[.12em] text-faint">轻点任意处跳过</div>
          </div>
        </button>
      )}

      <Container>
        <section className="rounded-lg border border-border bg-card px-10 py-9 max-sm:px-[22px] max-sm:py-7">
          <h1 className="m-0 mb-2.5 text-[26px] font-bold leading-[1.3] tracking-[-.4px] max-sm:text-[22px]">南苑银杏</h1>
          <p className="m-0 max-w-[620px] text-sm leading-[1.8] text-muted-foreground">
            南洋模范中学学生账号与资料中心，由学生团队维护。本校凭学号建档，外校凭一次性邀请码试点加入。
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {primaryHref.startsWith('/') && !primaryHref.startsWith('/api/') ? (
              <Button asChild variant="primary" className="h-[38px] px-[18px] text-[13.5px]"><Link to={primaryHref}>{primaryLabel}</Link></Button>
            ) : (
              <Button asChild variant="primary" className="h-[38px] px-[18px] text-[13.5px]"><a href={withBase(primaryHref)}>{primaryLabel}</a></Button>
            )}
            <Button asChild className="h-[38px] px-[18px] text-[13.5px]"><Link to="/users">用户广场</Link></Button>
          </div>
        </section>

        <div className="mt-4 rounded-lg border border-border bg-card p-[22px]">
          <h2 className="m-0 mb-4 text-[15px] font-semibold">账号规则</h2>
          <ul className="mt-4 list-disc pl-5 text-[13.5px] leading-[2] text-muted-foreground marker:text-faint">
            <li>本校：用<a href="https://user.nymf.top/login" className="text-primary hover:underline">南模学生 ID</a>登录，按学号建立唯一档案；昵称、等级与资料不由身份源覆盖</li>
            <li>外校试点：凭一次性邀请码在<a href="https://user.nymf.top/register" className="text-primary hover:underline">身份站</a>注册，用后失效；可凭注册后的查询码在<a href="https://user.nymf.top/status" className="text-primary hover:underline">审批状态页</a>核对进度</li>
            <li>问题与建议走<a href="/ticket" className="text-primary hover:underline">工单</a>，提交后会生成一个可追踪的令牌</li>
          </ul>
          <Link to="/?intro=1" className="text-xs text-primary hover:underline">重看开场</Link>
        </div>
      </Container>
    </>
  )
}
