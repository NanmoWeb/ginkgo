import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { api, ssoConfig, type SsoConfig } from '@/lib/api'
import { useTitle } from '@/lib/hooks'
import { Field, PasswordInput } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AuthBrand } from './Login'
import { withBase } from '@/lib/base'

const schema = z.object({
  username: z.string().trim().min(3, '用户名至少 3 个字符').max(20, '用户名最多 20 个字符'),
  password: z.string().min(6, '密码至少 6 位'),
  realName: z.string(),
  studentNo: z.string(),
  gradYear: z.string(),
  className: z.string(),
  campus: z.string(),
})
type Form = z.infer<typeof schema>

export default function Register() {
  useTitle('注册')
  const [sso, setSso] = useState<SsoConfig>({ enabled: false })
  const navigate = useNavigate()

  useEffect(() => { ssoConfig().then(setSso) }, [])

  const { register, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { username: '', password: '', realName: '', studentNo: '', gradYear: '', className: '', campus: '' },
  })

  const onSubmit = handleSubmit(async (v) => {
    try {
      await api('/api/register', {
        method: 'POST',
        json: {
          username: v.username.trim(), password: v.password,
          realName: v.realName.trim(), studentNo: v.studentNo.trim(), gradYear: v.gradYear.trim(),
          className: v.className.trim(), campus: v.campus.trim(),
        },
      })
      toast('注册成功，请登录')
      navigate('/login')
    } catch (e) {
      toast((e as Error).message)
    }
  })

  return (
    <main className="mx-auto my-16 w-full max-w-[420px] max-sm:my-7 max-sm:px-3.5">
      <AuthBrand sub="创建你的 Ginkgo 账号" />
      <div className="rounded-lg border border-border bg-card p-8 shadow-[0_4px_12px_rgba(16,24,40,.06),0_2px_4px_rgba(16,24,40,.04)] max-sm:p-6">
        <h1 className="m-0 mb-1 text-center text-[21px] font-bold tracking-[-.3px]">注册</h1>
        <p className="mb-[26px] mt-1 text-center text-[13px] text-muted-foreground">本校凭学号建档，外校凭一次性邀请码试点加入</p>

        {sso.enabled && (
          <a href="https://user.nymf.top/register" className="mb-1.5 block w-full">
            <Button variant="primary" className="w-full">使用南模学生 ID 注册</Button>
          </a>
        )}

        <details open={!sso.enabled}>
          <summary className="my-4 mb-1 cursor-pointer list-none p-1.5 text-center text-[12.5px] text-muted-foreground hover:text-foreground">
            使用站内账号注册
          </summary>
          <form onSubmit={onSubmit} noValidate>
            <Field label="用户名" htmlFor="ru" required hint="3–20 字符，注册后不可修改">
              <Input id="ru" autoComplete="username" {...register('username')} />
            </Field>
            <Field label="密码" htmlFor="rp" required hint="至少 6 位">
              <PasswordInput id="rp" autoComplete="new-password" {...register('password')} />
            </Field>
            <Field label="真实姓名" htmlFor="rn" hint="以下资料注册后锁定，改错需提交申请由管理员审核">
              <Input id="rn" {...register('realName')} />
            </Field>
            <Field label="学号" htmlFor="rs">
              <Input id="rs" placeholder="如 20290766，官方号可留空" {...register('studentNo')} />
            </Field>
            <Field label="毕业届" htmlFor="rg">
              <Input id="rg" placeholder="如 2029" {...register('gradYear')} />
            </Field>
            <Field label="班级" htmlFor="rc">
              <Input id="rc" placeholder="如 7班" {...register('className')} />
            </Field>
            <Field label="分校" htmlFor="rcm">
              <Input id="rcm" placeholder="总校 / 分校" {...register('campus')} />
            </Field>
            <Button variant="primary" type="submit" className="w-full" disabled={formState.isSubmitting}>
              {formState.isSubmitting ? '注册中…' : '注册'}
            </Button>
          </form>
          <div className="my-5 flex items-center gap-3 text-xs text-faint">
            <span className="h-px flex-1 bg-border" />已有账号？<span className="h-px flex-1 bg-border" />
          </div>
          {sso.enabled
            ? <a href={withBase(sso.authorizePath || '/api/sso/start')}><Button className="w-full">去登录</Button></a>
            : <Link to="/login"><Button className="w-full">去登录</Button></Link>}
        </details>
      </div>
    </main>
  )
}
