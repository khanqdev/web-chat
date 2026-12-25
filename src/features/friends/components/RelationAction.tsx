import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { MessageButton } from '@/features/chat'
import type { UserSearchResult } from '@/types/api'

import { useAcceptRequest, useDeclineRequest, useSendRequest, useWithdrawRequest } from '../api'

const chip = 'rounded-full bg-accent px-3 py-1 text-[0.8125rem] text-muted-foreground'

/** Nút thao tác theo quan hệ của kết quả tìm kiếm */
export function RelationAction({ result }: { result: UserSearchResult }) {
  const { t } = useTranslation('friends')
  const send = useSendRequest()
  const accept = useAcceptRequest()
  const decline = useDeclineRequest()
  const withdraw = useWithdrawRequest()
  const { user, relation, requestId } = result
  const name = user.displayName
  const pending = send.isPending || accept.isPending || decline.isPending || withdraw.isPending

  switch (relation) {
    case 'friend':
      return (
        <>
          <span className={chip}>{t('relation.friends')}</span>
          <MessageButton userId={user.id} name={name} />
        </>
      )
    case 'self':
      return <span className={chip}>{t('relation.self')}</span>
    case 'outgoing_request':
      return (
        <>
          <span className={chip}>{t('relation.requestSent')}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            aria-label={t('aria.withdrawTo', { name })}
            onClick={() => requestId && withdraw.mutate(requestId)}
          >
            {t('requests.withdraw')}
          </Button>
        </>
      )
    case 'incoming_request':
      return (
        <>
          <Button
            variant="gradient"
            size="sm"
            disabled={pending}
            aria-label={t('aria.acceptFrom', { name })}
            onClick={() => requestId && accept.mutate(requestId)}
          >
            {t('requests.accept')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            aria-label={t('aria.declineFrom', { name })}
            onClick={() => requestId && decline.mutate(requestId)}
          >
            {t('requests.decline')}
          </Button>
        </>
      )
    case 'none':
      return (
        <>
          <MessageButton userId={user.id} name={name} />
          <Button variant="gradient" size="sm" disabled={pending} onClick={() => send.mutate(user.id)}>
            {send.isPending && <Loader2 className="animate-spin" />}
            {t('relation.add')}
          </Button>
        </>
      )
  }
}
