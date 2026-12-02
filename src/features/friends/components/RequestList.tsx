import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { PersonRow } from '@/components/common/PersonRow'
import { Button } from '@/components/ui/button'
import { timeAgo } from '@/lib/time'

import { useAcceptRequest, useDeclineRequest, useFriendRequests, useWithdrawRequest } from '../api'
import { SkeletonRows } from './FriendList'
import { ListError } from './ListError'

function Section({ direction }: { direction: 'incoming' | 'outgoing' }) {
  const { t, i18n } = useTranslation('friends')
  const query = useFriendRequests(direction)
  const accept = useAcceptRequest()
  const decline = useDeclineRequest()
  const withdraw = useWithdrawRequest()
  const heading = useRef<HTMLHeadingElement>(null)
  const incoming = direction === 'incoming'

  // Hàng bị gỡ khỏi danh sách thì đưa focus về tiêu đề để không bị mất
  const focusHeading = { onSuccess: () => heading.current?.focus() }
  const busy = (m: { isPending: boolean; variables?: string }, id: string) => m.isPending && m.variables === id

  return (
    <section aria-labelledby={`${direction}-heading`}>
      <h2 id={`${direction}-heading`} ref={heading} tabIndex={-1} className="mb-1 font-semibold outline-none">
        {t(incoming ? 'requests.received' : 'requests.sent')}
      </h2>
      {query.isPending ? (
        <SkeletonRows count={3} />
      ) : query.isError ? (
        <ListError error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.items.length === 0 ? (
        <p className="py-3 text-muted-foreground">{t(incoming ? 'requests.emptyReceived' : 'requests.emptySent')}</p>
      ) : (
        <ul>
          {query.data.items.map((r) => {
            const person = incoming ? r.from : r.to
            const name = person.displayName
            const time = timeAgo(r.createdAt, i18n.language)
            return (
              <li key={r.id}>
                <PersonRow
                  user={person}
                  subtitle={incoming ? time : t('requests.sentAt', { time })}
                  actions={
                    incoming ? (
                      <>
                        <Button
                          variant="gradient"
                          size="sm"
                          disabled={busy(accept, r.id) || busy(decline, r.id)}
                          aria-label={t('aria.acceptFrom', { name })}
                          onClick={() => accept.mutate(r.id, focusHeading)}
                        >
                          {t('requests.accept')}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy(accept, r.id) || busy(decline, r.id)}
                          aria-label={t('aria.declineFrom', { name })}
                          onClick={() => decline.mutate(r.id, focusHeading)}
                        >
                          {t('requests.decline')}
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy(withdraw, r.id)}
                        aria-label={t('aria.withdrawTo', { name })}
                        onClick={() => withdraw.mutate(r.id, focusHeading)}
                      >
                        {t('requests.withdraw')}
                      </Button>
                    )
                  }
                />
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function RequestList() {
  return (
    <div className="flex flex-col gap-6">
      <Section direction="incoming" />
      <Section direction="outgoing" />
    </div>
  )
}
