import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/errors'

export function ListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation('friends')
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
