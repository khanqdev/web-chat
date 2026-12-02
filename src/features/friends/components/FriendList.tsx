import { Loader2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PersonRow } from '@/components/common/PersonRow'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { UserSummary } from '@/types/api'

import { useFriends, useUnfriend } from '../api'
import { ListError } from './ListError'
import { UnfriendDialog } from './UnfriendDialog'

export function FriendList({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation('friends')
  const friends = useFriends()
  const unfriend = useUnfriend()
  const [target, setTarget] = useState<UserSummary | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  if (friends.isPending) return <SkeletonRows count={5} />
  if (friends.isError) return <ListError error={friends.error} onRetry={() => void friends.refetch()} />

  const items = friends.data.pages.flatMap((p) => p.items)

  return (
    <section>
      <h2 ref={heading} tabIndex={-1} className="sr-only">
        {t('tabs.friends')}
      </h2>
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-muted-foreground">{t('friends.empty')}</p>
          <Button variant="gradient" onClick={onAdd}>
            {t('friends.emptyCta')}
          </Button>
        </div>
      ) : (
        <ul>
          {items.map((user) => (
            <li key={user.id}>
              <PersonRow
                user={user}
                actions={
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={unfriend.isPending && unfriend.variables === user.id}
                    aria-label={t('aria.unfriend', { name: user.displayName })}
                    onClick={() => setTarget(user)}
                  >
                    {t('friends.unfriend')}
                  </Button>
                }
              />
            </li>
          ))}
        </ul>
      )}
      {friends.hasNextPage && (
        <Button variant="outline" className="mt-2 w-full" disabled={friends.isFetchingNextPage} onClick={() => void friends.fetchNextPage()}>
          {friends.isFetchingNextPage && <Loader2 className="animate-spin" />}
          {t('friends.loadMore')}
        </Button>
      )}
      <UnfriendDialog
        name={target?.displayName ?? null}
        onCancel={() => setTarget(null)}
        onConfirm={() => {
          if (!target) return
          unfriend.mutate(target.id, { onSuccess: () => heading.current?.focus() })
          setTarget(null)
        }}
      />
    </section>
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
