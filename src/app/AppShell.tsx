import { MessageCircle, Settings, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, NavLink, Outlet } from 'react-router'

import { AuroraBackground } from '@/components/common/AuroraBackground'
import { ThemeToggle } from '@/components/common/ThemeToggle'
import { Toaster } from '@/components/ui/sonner'
import { cn } from '@/lib/utils'
import { useSession } from '@/stores/session'

function RailLink({ to, label, children }: { to: string; label: string; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      aria-label={label}
      title={label}
      className={({ isActive }) =>
        cn(
          'relative grid size-11 place-items-center rounded-[0.875rem] text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring',
          isActive && 'bg-glass-strong text-foreground',
        )
      }
    >
      {children}
    </NavLink>
  )
}

/** Khung ứng dụng sau đăng nhập: thanh icon bên trái (dưới cùng khi màn hẹp) + nội dung */
export function AppShell() {
  const { t } = useTranslation()
  const signedIn = useSession((s) => !!s.accessToken)

  // Refresh thất bại ở bất kỳ đâu sẽ xoá phiên → về đăng nhập
  if (!signedIn) return <Navigate to="/login" replace />

  return (
    <div className="relative flex h-dvh flex-col-reverse md:flex-row">
      <AuroraBackground />
      <nav className="glass relative z-10 flex shrink-0 items-center justify-around gap-2 px-2 py-2 md:w-17 md:flex-col md:justify-start md:rounded-none md:px-0 md:py-4">
        <RailLink to="/" label={t('nav.messages')}>
          <MessageCircle className="size-5" />
        </RailLink>
        <RailLink to="/contacts" label={t('nav.contacts')}>
          <Users className="size-5" />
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
    </div>
  )
}
