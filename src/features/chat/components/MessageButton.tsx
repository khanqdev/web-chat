import { Loader2, MessageCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'

import { useOpenDirect } from '../api'

export function MessageButton({ userId, name }: { userId: string; name: string }) {
  const { t } = useTranslation('chat')
  const navigate = useNavigate()
  const open = useOpenDirect()

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={open.isPending}
      aria-label={t('messageTo', { name })}
      onClick={() => open.mutate(userId, { onSuccess: (c) => void navigate(`/c/${c.id}`) })}
    >
      {open.isPending ? <Loader2 className="animate-spin" /> : <MessageCircle />}
      <span className="max-sm:hidden">{t('message')}</span>
    </Button>
  )
}
