import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { GlassPanel } from '@/components/common/GlassPanel'
import { Button } from '@/components/ui/button'
import { useLogout } from '@/features/auth'
import { useSession } from '@/stores/session'

/** Màn tạm cho tới khi có khung chat; nằm trong AppShell */
export function HomePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useSession((s) => s.user)
  const logout = useLogout()

  return (
    <GlassPanel className="mx-auto mt-[10vh] flex w-full max-w-md flex-col gap-3 p-8">
      <h1 className="text-2xl font-bold">{t('home.title', { name: user?.displayName ?? '' })}</h1>
      <p className="text-muted-foreground">{t('home.description')}</p>
      <Button
        variant="outline"
        className="h-11 rounded-[0.875rem]"
        disabled={logout.isPending}
        onClick={() =>
          logout.mutate(undefined, {
            onSettled: () => void navigate('/login', { replace: true }),
          })
        }
      >
        {t('home.logout')}
      </Button>
    </GlassPanel>
  )
}
