import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Icon } from '@/lib/morph'
import { Num } from '@/lib/motion'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { friendlyError } from '@/lib/format'
import type { Me } from '@/lib/auth'
import { withBase } from '@/lib/base'

type AvatarUser = { nickname?: string; avatar?: string } | null | undefined

/** 头像：有图用图，无图用昵称首字 + 品牌色块 */
export function Avatar({ user, size = 34, className }: { user: AvatarUser; size?: number; className?: string }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) }
  if (user?.avatar) {
    return (
      <img
        src={withBase(`/uploads/${encodeURIComponent(user.avatar)}`)}
        alt=""
        style={style}
        className={cn('inline-grid shrink-0 place-items-center rounded-full object-cover', className)}
      />
    )
  }
  const ch = user?.nickname ? Array.from(user.nickname)[0] : '?'
  return (
    <span
      style={style}
      className={cn('avatar-grad inline-grid shrink-0 place-items-center rounded-full font-semibold text-white', className)}
    >
      {ch}
    </span>
  )
}

/** 等级进度条：满级只显示已满级 */
export function LevelBar({ user }: { user: Pick<Me, 'level' | 'xp' | 'levelStart' | 'levelTarget'> }) {
  const start = user.levelStart || 0
  const target = user.levelTarget || 0
  const pct = target > start ? Math.min(100, Math.round(((user.xp - start) / (target - start)) * 100)) : 100
  return (
    <div>
      <div className="mt-2 h-[7px] overflow-hidden rounded-md bg-secondary">
        <i className="level-bar-fill block h-full origin-left rounded-md transition-transform duration-600 ease-out" style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted-foreground">
        <span><Num value={user.xp} duration={620} /> XP</span>
        {target > start ? <span>距 Lv.{user.level + 1} 还差 <Num value={target - user.xp} duration={620} /> XP</span> : <span>已满级</span>}
      </div>
    </div>
  )
}

export function PageHead({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-[26px] flex flex-wrap items-end justify-between gap-3 max-sm:mb-[18px]">
      <div>
        <h1 className="m-0 mb-1 text-[23px] font-bold tracking-[-.3px] max-sm:text-xl">{title}</h1>
        {description && <p className="m-0 text-[13px] text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  )
}

export function EmptyBox({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line-strong bg-card px-5 py-11 text-center text-muted-foreground">
      <h3 className="m-0 mb-1.5 text-[15px] font-semibold text-foreground">{title}</h3>
      {children && <p className="m-0 text-[13px] leading-[1.7]">{children}</p>}
      {action && <div className="mt-[18px] flex flex-wrap justify-center gap-2.5">{action}</div>}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-red-line bg-card px-5 py-9 text-center">
      <h3 className="m-0 mb-1.5 text-[15px] font-semibold text-primary">加载失败</h3>
      <p className="mx-auto my-0 max-w-[460px] break-words text-[13px] leading-[1.7] text-muted-foreground">{friendlyError(message)}</p>
      {onRetry && (
        <div className="mt-4">
          <Button size="sm" onClick={onRetry}><Icon name="refresh" size={15} />重试</Button>
        </div>
      )}
    </div>
  )
}

export function Loading({ label = '加载中…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-10 text-[13px] text-muted-foreground">
      <span className="inline-block size-[22px] animate-[ginkgo-spin_.7s_linear_infinite] rounded-full border-2 border-red-line border-t-primary" />
      {label}
    </div>
  )
}

/** 表单项：标签 + 控件 + 说明，统一间距 */
export function Field({ label, htmlFor, required, hint, children, className }: {
  label?: ReactNode; htmlFor?: string; required?: boolean; hint?: ReactNode; children: ReactNode; className?: string
}) {
  return (
    <div className={cn('mb-[15px]', className)}>
      {label && (
        <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-medium text-foreground">
          {label}{required && <span className="text-primary"> *</span>}
        </label>
      )}
      {children}
      {hint && <div className="mt-[5px] text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}

/** 密码输入框：显示/隐藏按钮，眼睛图标在 eye ↔ eyeOff 间形变 */
export function PasswordInput({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <Input {...props} type={show ? 'text' : 'password'} className={cn('pr-10', className)} />
      <button
        type="button"
        aria-label={show ? '隐藏密码' : '显示密码'}
        onClick={() => setShow(s => !s)}
        className="absolute right-1 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
      >
        <Icon name={show ? 'eyeOff' : 'eye'} size={17} />
      </button>
    </div>
  )
}
