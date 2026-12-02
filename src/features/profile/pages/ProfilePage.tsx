import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { GlassPanel } from '@/components/common/GlassPanel'
import { Button } from '@/components/ui/button'
import { useLogout } from '@/features/auth'
import { useSession } from '@/stores/session'

import { ProfileForm } from '../components/ProfileForm'

export function ProfilePage() {
  const { t } = useTranslation('profile')
  const navigate = useNavigate()
  const user = useSession((s) => s.user)
  const logout = useLogout()

  if (!user) return null

  return (
    <GlassPanel className="mx-auto flex w-full max-w-140 flex-col gap-6 p-6 md:p-8">
      <ProfileForm user={user} />
      <div className="border-t border-line pt-4">
        <Button
          variant="outline"
          className="h-11 rounded-[0.875rem]"
          disabled={logout.isPending}
          onClick={() => logout.mutate(undefined, { onSettled: () => void navigate('/login', { replace: true }) })}
        >
          {t('signOut')}
        </Button>
      </div>
    </GlassPanel>
  )
}
