import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'

import { ListError, SkeletonRows } from '@/components/common/ListState'
import { UserAvatar } from '@/components/common/UserAvatar'
import { useDebounced } from '@/hooks/use-debounced'

import { useOpenDirect, useSearch } from '../api'

const ROW =
  'flex w-full items-center gap-3 rounded-2xl p-2.5 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring disabled:opacity-60'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="px-2.5 py-1.5 text-xs font-semibold text-muted-foreground uppercase">{title}</h2>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </section>
  )
}

/** Kết quả tìm bạn bè và nhóm (M7-01) */
export function SearchResults({ term, onPick }: { term: string; onPick: () => void }) {
  const { t } = useTranslation('chat')
  const navigate = useNavigate()
  const open = useOpenDirect()
  const query = useSearch(useDebounced(term, 300))

  if (query.isPending) {
    return (
      <div className="px-4">
        <SkeletonRows count={3} />
      </div>
    )
  }
  if (!query.data) {
    return (
      <div className="px-5">
        <ListError error={query.error} onRetry={() => void query.refetch()} />
      </div>
    )
  }

  const { friends, groups } = query.data
  return (
    <div className="min-h-0 grow overflow-y-auto px-2 pb-2">
      <p role="status" className={friends.length + groups.length ? 'sr-only' : 'px-3 py-8 text-center text-muted-foreground'}>
        {friends.length + groups.length ? t('search.found', { count: friends.length + groups.length }) : t('search.none')}
      </p>
      {friends.length > 0 && (
        <Section title={t('search.friends')}>
          {friends.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                className={ROW}
                disabled={open.isPending}
                onClick={() =>
                  open.mutate(u.id, {
                    onSuccess: (c) => {
                      onPick()
                      void navigate(`/c/${c.id}`)
                    },
                  })
                }
              >
                <UserAvatar user={u} />
                <span className="truncate font-medium">{u.displayName}</span>
              </button>
            </li>
          ))}
        </Section>
      )}
      {groups.length > 0 && (
        <Section title={t('search.groups')}>
          {groups.map((c) => (
            <li key={c.id}>
              <Link to={`/c/${c.id}`} className={ROW} onClick={onPick}>
                <UserAvatar user={{ displayName: c.name ?? '', avatarUrl: c.avatarUrl }} />
                <span className="truncate font-medium">{c.name}</span>
              </Link>
            </li>
          ))}
        </Section>
      )}
    </div>
  )
}
