import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { GlassPanel } from '@/components/common/GlassPanel'
import { ListError, SkeletonRows } from '@/components/common/ListState'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PushPrompt } from '@/features/notifications'
import { publish } from '@/lib/realtime'
import { listTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useConnection } from '@/stores/connection'
import { useSession } from '@/stores/session'
import type { Conversation } from '@/types/api'

import { useConversations } from '../api'
import { CreateGroupDialog } from './CreateGroupDialog'
import { SearchResults } from './SearchResults'

export function ConversationList({ activeId, className }: { activeId?: string; className?: string }) {
  const { t } = useTranslation('chat')
  const query = useConversations()
  const connected = useConnection((s) => s.status === 'connected')
  const items = query.data?.pages.flatMap((p) => p.items)
  const [term, setTerm] = useState('')
  const searching = !!term.trim()

  // Tin đến lúc đang offline: báo "đã nhận" khi tải được danh sách (server chỉ phát khi giá trị tăng)
  useEffect(() => {
    if (!connected) return
    for (const c of query.data?.pages.flatMap((p) => p.items) ?? []) {
      if (c.me.unreadCount > 0) publish('/app/messages.delivered', { conversationId: c.id, seq: c.lastSeq })
    }
  }, [connected, query.data])

  return (
    <GlassPanel className={cn('flex w-full shrink-0 flex-col overflow-hidden md:w-[20.625rem]', className)}>
      <div className="flex items-center gap-2 px-5 pt-5 pb-3">
        <h1 className="grow text-[1.375rem] font-bold">{t('title')}</h1>
        <CreateGroupDialog />
      </div>
      <PushPrompt />
      <div className="px-4 pb-2">
        <Input
          type="search"
          value={term}
          maxLength={50}
          aria-label={t('search.label')}
          placeholder={t('search.label')}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setTerm('')}
        />
      </div>
      {searching && <SearchResults term={term.trim()} onPick={() => setTerm('')} />}
      <nav aria-label={t('listLabel')} hidden={searching} className="min-h-0 grow overflow-y-auto px-2 pb-2">
        {query.isPending ? (
          <div className="px-2">
            <SkeletonRows count={6} />
          </div>
        ) : !items ? (
          <div className="px-3">
            <ListError error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-3 py-8 text-center">
            <p className="text-muted-foreground">{t('empty')}</p>
            <Button asChild variant="gradient">
              <Link to="/contacts">{t('emptyCta')}</Link>
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {items.map((c) => (
              <li key={c.id}>
                <ConversationRow conversation={c} active={c.id === activeId} />
              </li>
            ))}
          </ul>
        )}
        {query.hasNextPage && (
          <Button variant="ghost" className="mt-1 w-full" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            {t('loadMore')}
          </Button>
        )}
      </nav>
    </GlassPanel>
  )
}

function ConversationRow({ conversation: c, active }: { conversation: Conversation; active: boolean }) {
  const { t, i18n } = useTranslation('chat')
  const myId = useSession((s) => s.user?.id)
  const name = c.peer?.displayName ?? c.name ?? ''
  const unread = c.me.unreadCount
  const last = c.lastMessage
  const kind = last?.type === 'image' || last?.type === 'file' ? t(`attach.preview.${last.type}`) : null
  const body = [kind, last?.text].filter(Boolean).join(' ')
  const text = last?.recalled ? t('recalled') : last?.type === 'system' ? t('system.other') : body
  const mine = last?.sender?.id === myId
  const preview =
    !last || !body || last.recalled || last.type === 'system'
      ? text
      : mine
        ? t('you', { text })
        : c.type === 'group' && last.sender
          ? `${last.sender.displayName}: ${text}`
          : text

  return (
    <Link
      to={`/c/${c.id}`}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'flex items-center gap-3 rounded-2xl p-2.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring',
        active && 'bg-primary/15 hover:bg-primary/15',
      )}
    >
      <UserAvatar user={{ displayName: name, avatarUrl: c.peer?.avatarUrl ?? c.avatarUrl }} className="size-11.5" />
      <span className="min-w-0 grow">
        <span className="flex gap-2">
          <span className={cn('grow truncate text-[0.9375rem] font-semibold', unread > 0 && 'font-bold')}>{name}</span>
          <time
            dateTime={c.updatedAt}
            className={cn('shrink-0 text-xs text-muted-foreground', unread > 0 && 'font-semibold text-accent-ink')}
          >
            {listTime(c.updatedAt, i18n.language)}
          </time>
        </span>
        <span className="flex items-center gap-2">
          <span className={cn('grow truncate text-[0.8125rem] text-muted-foreground', unread > 0 && 'font-semibold text-foreground')}>
            {preview}
          </span>
          {unread > 0 && (
            <span className="min-w-5 shrink-0 rounded-full bg-accent-gradient px-1.5 text-center text-xs leading-5 font-semibold text-white">
              <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>
              <span className="sr-only">{t('unread', { count: unread })}</span>
            </span>
          )}
        </span>
      </span>
    </Link>
  )
}
