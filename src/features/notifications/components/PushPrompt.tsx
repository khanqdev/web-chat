import { Bell } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useSession } from '@/stores/session'

import { useEnablePush, usePushStatus } from '../api'

/** "Để sau" chỉ tính trong phiên tab này */
const dismissedKey = (userId: string) => `push-dismissed:${userId}`

function wasDismissed(userId: string) {
  try {
    return !!sessionStorage.getItem(dismissedKey(userId))
  } catch {
    return false
  }
}

export function PushPrompt() {
  const { t } = useTranslation()
  const userId = useSession((s) => s.user?.id ?? '')
  const status = usePushStatus()
  const enable = useEnablePush()
  const [dismissed, setDismissed] = useState(() => wasDismissed(userId))

  // status.data chỉ có khi trình duyệt hỗ trợ và server có khoá
  if (dismissed || !status.data || status.data.subscribed || Notification.permission === 'denied') return null
  const { publicKey } = status.data

  return (
    <section aria-labelledby="push-prompt-title" className="mx-3 mb-2 flex gap-3 rounded-2xl bg-primary/10 p-3">
      <Bell className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <h2 id="push-prompt-title" className="text-sm font-semibold">
          {t('push.title')}
        </h2>
        <p className="text-[0.8125rem] text-muted-foreground">{t('push.body')}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="gradient" disabled={enable.isPending} onClick={() => enable.mutate(publicKey)}>
            {t('push.enable')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              try {
                sessionStorage.setItem(dismissedKey(userId), '1')
              } catch {
                // bị chặn: chỉ ẩn tới khi component dựng lại
              }
              setDismissed(true)
            }}
          >
            {t('push.later')}
          </Button>
        </div>
      </div>
    </section>
  )
}
