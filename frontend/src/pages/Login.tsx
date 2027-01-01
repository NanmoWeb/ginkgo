import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { api, ssoConfig, type SsoConfig } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useTitle } from '@/lib/hooks'
import { withBase } from '@/lib/base'
import { Field, PasswordInput } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const schema = z.object({
  username: z.string().min(1, '请输入用户名'),
  password: z.string().min(1, '请输入密码'),
})
type Form = z.infer<typeof schema>

export function AuthBrand({ sub }: { sub: string }) {
  return (
    <div className="mb-[22px] flex items-center gap-3 pl-1">
      <span className="grid h-[58px] w-8 shrink-0 place-items-center">
        <img src={withBase('/assets/nanmo-crest.svg')} alt="南模校徽" className="block h-full w-full object-contain" />
      </span>
      <div>
        <div className="text-lg font-bold tracking-[-.3px]">南苑银杏</div>
        <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>
      </div>
    </div>
  )
}

export default function Login() {
  useTitle('登录')
  const [sso, setSso] = useState<SsoConfig>({ enabled: false })
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { refreshMe } = useAuth()

  useEffect(() => { ssoConfig().then(setSso) }, [])

  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(schema) })
  const nextParam = params.get('next') || ''
  const next = /^\/[a-zA-Z0-9_\-/]*$/.test(nextParam) && !nextParam.startsWith('//') ? nextParam : '/dashboard'

  const onSubmit = handleSubmit(async (v) => {
    try {
      await api('/api/login', { method: 'POST', json: { username: v.username.trim(), password: v.password } })
      await refreshMe()
      navigate(next, { replace: true })
    } catch (e) {
      toast((e as Error).message)
    }
  })

  return (
    <main className="mx-auto my-16 w-full max-w-[420px] px-0 max-sm:my-7 max-sm:px-3.5">
      <AuthBrand sub="南洋模范中学面向全校的学生社区" />
      <div className="rounded-lg border border-border bg-card p-8 shadow-[0_4px_12px_rgba(16,24,40,.06),0_2px_4px_rgba(16,24,40,.04)] max-sm:p-6">
        <h1 className="m-0 mb-1 text-center text-[21px] font-bold tracking-[-.3px]">登录</h1>
        <p className="mb-[26px] mt-1 text-center text-[13px] text-muted-foreground">请登录以访问南苑银杏</p>

        {sso.enabled && (
          <a href={withBase(sso.authorizePath || '/api/sso/start')} className="mb-4 block w-full">
            <Button variant="primary" className="w-full">使用南模学生 ID 登录</Button>
          </a>
        )}

        <details open={!sso.enabled}>
          <summary className="my-4 mb-1 cursor-pointer list-none p-1.5 text-center text-[12.5px] text-muted-foreground hover:text-foreground">
            使用站内账号登录
          </summary>
          <form onSubmit={onSubmit} noValidate>
            <Field label="用户名" htmlFor="username">
              <Input id="username" autoComplete="username" {...register('username')} />
            </Field>
            <Field label="密码" htmlFor="password">
              <PasswordInput id="password" autoComplete="current-password" {...register('password')} />
            </Field>
            <Button variant="primary" type="submit" className="w-full" disabled={formState.isSubmitting}>
              {formState.isSubmitting ? '登录中…' : '登录'}
            </Button>
          </form>
          <div className="my-5 flex items-center gap-3 text-xs text-faint">
            <span className="h-px flex-1 bg-border" />还没有账号？<span className="h-px flex-1 bg-border" />
          </div>
          {sso.enabled
            ? <a href="https://user.nymf.top/register"><Button className="w-full">去注册</Button></a>
            : <Link to="/register"><Button className="w-full">去注册</Button></Link>}
        </details>
      </div>
    </main>
  )
}
