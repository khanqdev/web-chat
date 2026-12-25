import { MessageCircle, Settings, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router'

import { AuroraBackground } from '@/components/common/AuroraBackground'
import { ConnectionBanner } from '@/components/common/ConnectionBanner'
import { ThemeToggle } from '@/components/common/ThemeToggle'
import { Toaster } from '@/components/ui/sonner'
import { ChatPresence, chatEventHandlers } from '@/features/chat'
import { friendEventHandlers, useIncomingRequestCount } from '@/features/friends'
import { PushSession } from '@/features/notifications'
import { useRealtime } from '@/lib/realtime'
import { cn } from '@/lib/utils'
import { useSession } from '@/stores/session'

const eventHandlers = { ...friendEventHandlers, ...chatEventHandlers }

function RailLink({ to, label, active, children }: { to: string; label: string; active?: boolean; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      aria-label={label}
      title={label}
      className={({ isActive }) =>
        cn(
          'relative grid size-11 place-items-center rounded-[0.875rem] text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring',
          (active ?? isActive) && 'bg-glass-strong text-foreground',
        )
      }
    >
      {children}
    </NavLink>
  )
}

/** Tách riêng để query chỉ chạy khi đã đăng nhập (AppShell trả về sớm khi mất phiên) */
function RequestsBadge() {
  const { t } = useTranslation()
  const incoming = useIncomingRequestCount()
  if (incoming === 0) return null
  return (
    <span
      role="img"
      aria-label={t('nav.requestsBadge', { count: incoming })}
      className="absolute top-0.5 right-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[0.6875rem] leading-4 text-primary-foreground"
    >
      {incoming > 99 ? '99+' : incoming}
    </span>
  )
}

/** Khung ứng dụng sau đăng nhập: thanh icon bên trái (dưới cùng khi màn hẹp) + nội dung */
export function AppShell() {
  const { t } = useTranslation()
  const signedIn = useSession((s) => !!s.accessToken)
  const { pathname } = useLocation()
  // Đang ở màn chat thì biểu tượng Tin nhắn được chọn cả với /c/:id
  const inChat = pathname === '/' || pathname.startsWith('/c/')
  useRealtime(eventHandlers)

  // Refresh thất bại ở bất kỳ đâu sẽ xoá phiên → về đăng nhập
  if (!signedIn) return <Navigate to="/login" replace />

  return (
    <div className="relative flex h-dvh flex-col-reverse md:flex-row">
      <AuroraBackground />
      <ConnectionBanner />
      <nav className="glass relative z-10 flex shrink-0 items-center justify-around gap-2 px-2 py-2 md:w-17 md:flex-col md:justify-start md:rounded-none md:px-0 md:py-4">
        <RailLink to="/" label={t('nav.messages')} active={inChat}>
          <MessageCircle className="size-5" />
        </RailLink>
        <RailLink to="/contacts" label={t('nav.contacts')}>
          <Users className="size-5" />
          <RequestsBadge />
        </RailLink>
        <ThemeToggle className="size-11 md:mt-auto" />
        <RailLink to="/settings/profile" label={t('nav.settings')}>
          <Settings className="size-5" />
        </RailLink>
      </nav>
      <main className="relative min-h-0 grow overflow-y-auto p-4">
        <Outlet />
      </main>
      <Toaster />
      <PushSession />
      <ChatPresence />
    </div>
  )
}
