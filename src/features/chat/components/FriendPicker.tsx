import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ListError, SkeletonRows } from '@/components/common/ListState'
import { PersonRow } from '@/components/common/PersonRow'
import { Input } from '@/components/ui/input'
import { useFriends } from '@/features/friends'

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()

/** Chọn nhiều bạn bè, lọc theo tên (không phân biệt dấu) */
export function FriendPicker({
  selected,
  onChange,
  exclude = [],
}: {
  selected: string[]
  onChange: (ids: string[]) => void
  exclude?: string[]
}) {
  const { t } = useTranslation('chat')
  const [term, setTerm] = useState('')
  const friends = useFriends()
  const { hasNextPage, isFetching, isError, fetchNextPage } = friends

  // Server chưa có tìm bạn theo tên: tải hết các trang rồi lọc ở client (~100 người dùng)
  useEffect(() => {
    if (hasNextPage && !isFetching && !isError) void fetchNextPage()
  }, [hasNextPage, isFetching, isError, fetchNextPage])

  if (friends.isPending) return <SkeletonRows count={4} />
  if (!friends.data) return <ListError error={friends.error} onRetry={() => void friends.refetch()} />

  const items = friends.data.pages
    .flatMap((p) => p.items)
    .filter((u) => !exclude.includes(u.id) && plain(u.displayName).includes(plain(term.trim())))

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <Input type="search" value={term} aria-label={t('group.search')} placeholder={t('group.search')} onChange={(e) => setTerm(e.target.value)} />
      <ul className="max-h-72 min-h-0 overflow-y-auto">
        {items.map((u) => (
          <li key={u.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-accent">
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-primary"
                checked={selected.includes(u.id)}
                onChange={(e) => onChange(e.target.checked ? [...selected, u.id] : selected.filter((id) => id !== u.id))}
              />
              <span className="min-w-0 grow">
                <PersonRow user={u} />
              </span>
            </label>
          </li>
        ))}
      </ul>
      {items.length === 0 && <p className="py-2 text-center text-sm text-muted-foreground">{t('group.noFriends')}</p>}
    </div>
  )
}
