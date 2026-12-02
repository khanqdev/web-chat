import { WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useConnection } from '@/stores/connection'

const DELAY_MS = 2000

/** Báo cập nhật trực tiếp đang tạm dừng; chỉ hiện khi mất kết nối quá 2 giây để tránh nhấp nháy */
export function ConnectionBanner() {
  const { t } = useTranslation()
  const lost = useConnection((s) => s.status === 'disconnected' || (s.status === 'connecting' && s.everConnected))
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!lost) return
    const id = setTimeout(() => setVisible(true), DELAY_MS)
    return () => {
      clearTimeout(id)
      setVisible(false)
    }
  }, [lost])

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={t('connection.statusLabel')}
      className="pointer-events-none absolute inset-x-0 top-2 z-20 flex justify-center px-4"
    >
      {visible && (
        <p className="flex items-center gap-2 rounded-full bg-glass-strong px-4 py-1.5 text-[0.8125rem] shadow-md motion-safe:animate-in motion-safe:fade-in">
          <WifiOff className="size-4" aria-hidden="true" />
          {t('connection.paused')}
        </p>
      )}
    </div>
  )
}
