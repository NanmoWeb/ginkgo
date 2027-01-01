import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Icon } from '@/lib/morph'
import { useAuth } from '@/lib/auth'
import { useTheme } from '@/lib/theme'
import { ssoConfig, type SsoConfig } from '@/lib/api'
import { Avatar } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { IconName } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { withBase } from '@/lib/base'

interface NavItem { to: string; label: string; icon: IconName }

function useNavItems(role?: string): NavItem[] {
  const items: NavItem[] = [
    { to: '/dashboard', label: '仪表盘', icon: 'dashboard' },
    { to: '/users', label: '用户广场', icon: 'users' },
    { to: '/profile', label: '个人页', icon: 'user' },
    { to: '/settings', label: '设置', icon: 'settings' },
    { to: '/files', label: '文件', icon: 'files' },
  ]
  if (role === 'admin') items.push({ to: '/admin', label: '管理', icon: 'shield' })
  return items
}

export function AppShell() {
  const { me, unread, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const nav = useNavItems(me?.role)
  const [sso, setSso] = useState<SsoConfig>({ enabled: false })
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (!me) ssoConfig().then(setSso)
  }, [me])

  const loginHref = sso.enabled ? (sso.authorizePath || '/api/sso/start') : '/login'
  const regHref = sso.enabled ? 'https://user.nymf.top/register' : '/register'
  const isTicket = location.pathname.startsWith('/ticket')

  const onLogout = async () => {
    await logout()
    navigate('/')
  }

  return (
    <div className="min-h-dvh">
      {/* 顶栏 */}
      <header className="topbar sticky top-0 z-30 flex h-[60px] items-center gap-7 border-b border-border bg-card/88 px-7 backdrop-blur-md backdrop-saturate-150 max-sm:h-[54px] max-sm:gap-2.5 max-sm:px-3.5">
        <Link to="/" className="flex items-center gap-2.5 font-bold tracking-[-.2px] text-foreground">
          <span className="grid h-10 w-[22px] place-items-center max-sm:h-[34px] max-sm:w-[19px]">
            <img src={withBase('/assets/nanmo-crest.svg')} alt="南模校徽" className="block h-full w-full object-contain" />
          </span>
          <span className="text-base max-sm:text-[15px]">南苑银杏</span>
        </Link>

        {!isTicket && (
          <nav className="flex flex-1 items-center gap-0.5 max-sm:hidden">
            {nav.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => cn(
                  'inline-flex items-center gap-1.5 rounded-sm px-3 py-[7px] text-[13.5px] font-medium transition-colors',
                  isActive ? 'bg-red-soft font-semibold text-primary' : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                )}
              >
                <Icon name={item.icon} size={16} />
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
        {isTicket && <div className="flex-1" />}

        <div className={cn('flex items-center gap-3.5', !isTicket && 'max-sm:ml-auto')}>
          <Button variant="ghost" size="icon" onClick={toggle} title="切换深浅色" aria-label="切换深浅色" className="size-[34px] rounded-lg max-sm:size-[34px]">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          </Button>

          {me ? (
            <>
              <Link to="/notifications" title="通知" aria-label="通知" className="relative inline-grid size-[34px] place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
                <Icon name={unread > 0 ? 'bell' : 'bellCheck'} size={19} />
                {unread > 0 && (
                  <span className="absolute -right-1 -top-[3px] grid h-4 min-w-4 animate-[badge-pop_.18s_ease] place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground shadow-[0_0_0_2px_var(--background)]">
                    {unread}
                  </span>
                )}
              </Link>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label="账户菜单" className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border-0 bg-transparent p-0.5 hover:bg-secondary">
                    <Avatar user={me} size={32} />
                    <svg width="8" height="5" viewBox="0 0 8 5" aria-hidden="true" className="text-muted-foreground"><path d="M1 1l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuLabel className="px-2 pb-3 pt-2">
                    <div className="flex items-center gap-2.5">
                      <Avatar user={me} size={38} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-foreground">
                          <span className="truncate">{me.nickname}</span>
                          <Badge variant="red" className="px-1.5 py-0 text-[10px]">Lv.{me.level}</Badge>
                        </div>
                        <div className="mt-0.5 truncate text-xs text-muted-foreground">@{me.handle || me.username}</div>
                      </div>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {([
                    ['/profile', '个人页', 'user'],
                    ['/settings', '设置', 'settings'],
                    ['/notifications', '通知中心', 'bell'],
                    ['/files', '我的文件', 'files'],
                    ['/ticket', '工单与反馈', 'ticket'],
                    ...(me.role === 'admin' ? [['/admin', '管理', 'shield']] : []),
                  ] as [string, string, IconName][]).map(([to, label, ic]) => (
                    <DropdownMenuItem key={to} asChild>
                      <Link to={to}><Icon name={ic} size={16} />{label}</Link>
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem danger onSelect={onLogout}><Icon name="logout" size={16} />退出登录</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <a href={loginHref} className="text-[13px] text-muted-foreground hover:text-foreground">登录</a>
              <Button asChild size="sm"><a href={regHref}>注册</a></Button>
            </>
          )}
        </div>
      </header>

      <Outlet />

      {/* 移动端底部导航 */}
      {me && !isTicket && (
        <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_12px_rgba(16,24,40,.04)] backdrop-blur-md sm:hidden">
          <div className="flex h-[58px]">
            {nav.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => cn(
                  'flex flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium',
                  isActive ? 'font-semibold text-primary' : 'text-muted-foreground',
                )}
              >
                <Icon name={item.icon} size={20} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  )
}

/** 居中的页面容器 */
export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <main className={cn('mx-auto w-full max-w-[1080px] px-6 pb-16 pt-8 max-sm:px-3.5 max-sm:pb-7 max-sm:pt-5', className)}>
      {children}
    </main>
  )
}
