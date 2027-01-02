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

/** 同一学号体系下的生态站点入口 */
const ECOSYSTEM: { href: string; label: string; icon: IconName }[] = [
  { href: 'https://blog.nymf.top', label: '博客', icon: 'files' },
  { href: 'https://forum.nymf.top', label: '论坛', icon: 'users' },
  { href: 'https://user.nymf.top', label: '账号中心', icon: 'shield' },
  { href: 'https://status.nymf.top', label: '服务状态', icon: 'zap' },
]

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

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 font-bold tracking-[-.2px] text-foreground">
      <span className="grid h-10 w-[22px] shrink-0 place-items-center max-sm:h-[34px] max-sm:w-[19px]">
        <img src={withBase('/assets/nanmo-crest.svg')} alt="南模校徽" className="block h-full w-full object-contain" />
      </span>
      <span className="text-base max-sm:text-[15px]">南苑银杏</span>
    </Link>
  )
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
  // 已登录且不在工单页时用悬浮岛侧栏承载主导航；未登录与工单页保留顶栏
  const withIsland = !!me && !isTicket

  const onLogout = async () => {
    await logout()
    navigate('/')
  }

  const themeBtn = (
    <Button variant="ghost" size="icon" onClick={toggle} title="切换深浅色" aria-label="切换深浅色" className="size-[34px] rounded-lg">
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
    </Button>
  )

  const onNotif = location.pathname.startsWith('/notifications')
  const bellLink = (
    <Link to="/notifications" title="通知" aria-label="通知" aria-current={onNotif ? 'page' : undefined} className={cn('relative inline-grid size-[34px] place-items-center rounded-lg transition-colors hover:bg-secondary hover:text-foreground', onNotif ? 'bg-secondary text-foreground' : 'text-muted-foreground')}>
      <Icon name={unread > 0 ? 'bell' : 'bellCheck'} size={19} />
      {unread > 0 && (
        <span className="absolute -right-1 -top-[3px] grid h-4 min-w-4 animate-[badge-pop_.18s_ease] place-items-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-4 text-primary-foreground shadow-[0_0_0_2px_var(--background)]">
          {unread}
        </span>
      )}
    </Link>
  )

  const ecoMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label="生态站点" title="生态站点" className="inline-flex h-[34px] items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
          <Icon name="dashboard" size={16} />
          <span className="max-sm:hidden">生态</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="px-2 py-1.5 text-xs">南苑银杏生态</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {ECOSYSTEM.map(e => (
          <DropdownMenuItem key={e.href} asChild>
            <a href={e.href} target="_blank" rel="noopener noreferrer"><Icon name={e.icon} size={16} />{e.label}</a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const accountMenu = me && (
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
  )

  // 移动端 / 平板底部导航（侧栏收起的宽度使用）
  const bottomNav = (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-nav backdrop-blur-md lg:hidden">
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
  )

  if (withIsland) {
    return (
      <div className="min-h-dvh">
        {/* 悬浮岛侧栏：四边 16px 留白、20px 圆角、一层低透明度投影 */}
        <aside className="fixed bottom-4 left-4 top-4 z-20 hidden w-[212px] flex-col overflow-y-auto rounded-[20px] border border-border bg-card px-3 pb-3 pt-4 shadow-island lg:flex">
          <div className="px-1.5 pb-3.5"><Brand /></div>
          <nav className="flex flex-col gap-0.5">
            {nav.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => cn(
                  'flex h-[38px] items-center gap-2.5 rounded-[10px] px-[11px] text-[13.5px] font-medium transition-colors',
                  isActive ? 'bg-red-soft font-semibold text-primary' : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                )}
              >
                <Icon name={item.icon} size={17} />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-4 border-t border-line-soft pt-3">
            <div className="px-[11px] pb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground/80">生态站点</div>
            <div className="flex flex-col gap-0.5">
              {ECOSYSTEM.map(e => (
                <a key={e.href} href={e.href} target="_blank" rel="noopener noreferrer"
                   className="flex h-[34px] items-center gap-2.5 rounded-[10px] px-[11px] text-[13px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
                  <Icon name={e.icon} size={16} />
                  {e.label}
                </a>
              ))}
            </div>
          </div>
          <div className="mt-auto flex items-center gap-1 border-t border-line-soft px-1 pt-3">
            {themeBtn}
            {bellLink}
            <span className="ml-auto">{accountMenu}</span>
          </div>
        </aside>

        {/* 侧栏收起时（<1024px）的窄顶栏 */}
        <header className="sticky top-0 z-30 flex h-[54px] items-center gap-2.5 border-b border-border bg-card/88 px-3.5 backdrop-blur-md backdrop-saturate-150 lg:hidden">
          <Brand />
          <div className="ml-auto flex items-center gap-2">
            {ecoMenu}
            {themeBtn}
            {bellLink}
            {accountMenu}
          </div>
        </header>

        <div className="lg:pl-[244px]">
          <Outlet />
        </div>

        {bottomNav}
      </div>
    )
  }

  return (
    <div className="min-h-dvh">
      {/* 顶栏（未登录 / 工单页） */}
      <header className="topbar sticky top-0 z-30 flex h-[60px] items-center gap-7 border-b border-border bg-card/88 px-7 backdrop-blur-md backdrop-saturate-150 max-sm:h-[54px] max-sm:gap-2.5 max-sm:px-3.5">
        <Brand />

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

        <div className={cn('flex items-center gap-3', !isTicket && 'max-sm:ml-auto')}>
          {ecoMenu}
          {themeBtn}
          {me ? (
            <>
              {bellLink}
              {accountMenu}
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

      {me && !isTicket && bottomNav}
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
