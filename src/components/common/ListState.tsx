import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/errors'

export function ListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div role="alert" className="flex flex-col items-start gap-2 py-4">
      <p className="text-danger">{t('loadError')}</p>
      <p className="text-[0.8125rem] text-muted-foreground">{errorMessage(error)}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t('retry')}
      </Button>
    </div>
  )
}

export function SkeletonRows({ count }: { count: number }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-3 py-2">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full rounded-[0.875rem]" />
      ))}
    </div>
  )
}
