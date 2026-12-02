import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

export function AuthTitle({ children }: { children: ReactNode }) {
  return <h1 className="mt-2 text-[26px] leading-tight font-bold tracking-[-0.01em]">{children}</h1>
}

export function OrDivider() {
  const { t } = useTranslation('auth')
  return (
    <div className="flex items-center gap-3 text-[13px] text-muted-foreground">
      <div className="h-px grow bg-line" />
      {t('login.or')}
      <div className="h-px grow bg-line" />
    </div>
  )
}
