import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'

import { ListError, SkeletonRows } from '@/components/common/ListState'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/errors'
import { ApiError } from '@/lib/http'
import { clockTime, dayLabel } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useOutbox } from '@/stores/outbox'
import { useSession } from '@/stores/session'
import type { Member } from '@/types/api'

import type { useMessages } from '../api'
import { ACK_TIMEOUT, receiptStatus, type Outgoing } from '../logic'
import { retryMessage } from '../send'

const GROUP_MS = 2 * 60_000

const bubble = 'max-w-[min(28.75rem,85%)] px-3.5 py-2.5 text-sm break-words whitespace-pre-wrap'
const mineBubble = cn(bubble, 'rounded-[1.25rem] rounded-br-md bg-accent-gradient text-white')
const theirBubble = cn(bubble, 'rounded-[1.25rem] rounded-bl-md border border-line bg-glass-strong')

// shortcut: không ảo hoá danh sách; chuyển sang react-virtuoso nếu cuộn giật khi đã tải hàng nghìn tin
export function MessageList({
  id,
  name,
  query,
  peer,
}: {
  id: string
  name: string
  query: ReturnType<typeof useMessages>
  peer: Member | undefined
}) {
  const { t, i18n } = useTranslation('chat')
  const myId = useSession((s) => s.user?.id)
  const pending = useOutbox(useShallow((s) => s.items.filter((m) => m.conversationId === id)))
  const messages = query.data ? [...query.data.pages].reverse().flatMap((p) => p.items) : []
  const saved = new Set(messages.map((m) => m.clientMsgId))
  const unsent = pending.filter((m) => !saved.has(m.clientMsgId))

  const scroller = useRef<HTMLDivElement>(null)
  /** Khoảng cách tới đáy: giữ nguyên khi chèn tin cũ lên đầu */
  const fromBottom = useRef(0)
  const unsentCount = useRef(unsent.length)
  const firstSeq = messages[0]?.seq
  const lastSeq = messages.at(-1)?.seq

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    // Mình vừa gửi thì luôn kéo xuống đáy
    if (unsent.length > unsentCount.current) fromBottom.current = 0
    unsentCount.current = unsent.length
    // Đang ở gần đáy thì bám đáy, ngược lại giữ nguyên chỗ đang đọc
    el.scrollTop = fromBottom.current < 80 ? el.scrollHeight : el.scrollHeight - el.clientHeight - fromBottom.current
  }, [firstSeq, unsent.length])

  // Tin mới ở cuối: chỉ kéo xuống nếu đang ở gần đáy
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (fromBottom.current < 80) el.scrollTop = el.scrollHeight
    else fromBottom.current = el.scrollHeight - el.clientHeight - el.scrollTop
  }, [lastSeq])

  const loadOlder = () => {
    if (query.hasNextPage && !query.isFetching && !query.isFetchNextPageError) void query.fetchNextPage()
  }

  return (
    <div
      ref={scroller}
      role="log"
      aria-label={t('log', { name })}
      tabIndex={0}
      onScroll={(e) => {
        const el = e.currentTarget
        fromBottom.current = el.scrollHeight - el.clientHeight - el.scrollTop
        if (el.scrollTop < 120) loadOlder()
      }}
      className="min-h-0 grow overflow-y-auto px-3 py-4 outline-none [overflow-anchor:none] focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset md:px-6"
    >
      {query.isPending ? (
        <SkeletonRows count={6} />
      ) : !query.data ? (
        <ListError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="flex min-h-full flex-col justify-end gap-1">
          {query.hasNextPage && (
            <Button
              variant="ghost"
              size="sm"
              className="self-center"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? t('loading') : query.isFetchNextPageError ? t('olderError') : t('older')}
            </Button>
          )}
          {messages.length === 0 && unsent.length === 0 && (
            <p className="m-auto text-center text-muted-foreground">{t('noMessages')}</p>
          )}
          {messages.map((m, i) => {
            const prev = messages[i - 1]
            const next = messages[i + 1]
            const mine = m.sender?.id === myId
            const day = dayLabel(m.createdAt, i18n.language)
            const newDay = !prev || dayLabel(prev.createdAt, i18n.language) !== day
            // Gom tin liên tiếp của cùng người trong 2 phút: chỉ tin cuối hiện giờ và trạng thái
            const endsGroup =
              !next ||
              next.sender?.id !== m.sender?.id ||
              Date.parse(next.createdAt) - Date.parse(m.createdAt) > GROUP_MS
            return (
              <div key={m.id} className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}>
                {newDay && (
                  <p className="my-2 self-center rounded-xl bg-accent px-3 py-0.5 text-xs text-muted-foreground">{day}</p>
                )}
                <div className={mine ? mineBubble : theirBubble}>{m.content}</div>
                {endsGroup && (
                  <p className="mb-2 text-xs text-muted-foreground">
                    <time dateTime={m.createdAt}>{clockTime(m.createdAt, i18n.language)}</time>
                    {mine && ` · ${t(`status.${receiptStatus(m.seq, peer)}`)}`}
                  </p>
                )}
              </div>
            )
          })}
          {unsent.map((m) => (
            <Unsent key={m.clientMsgId} message={m} />
          ))}
        </div>
      )}
    </div>
  )
}

function Unsent({ message }: { message: Outgoing }) {
  const { t } = useTranslation('chat')
  const failed = message.status === 'failed'
  const reason =
    message.error && message.error.code !== ACK_TIMEOUT
      ? errorMessage(new ApiError(0, message.error.code, message.error.details))
      : null

  return (
    <div className="flex flex-col items-end gap-1">
      <div className={cn(mineBubble, 'opacity-60')}>{message.content}</div>
      {failed ? (
        <p role="alert" className="max-w-[85%] text-right text-xs text-danger">
          {t('status.failed')}
          {reason && `. ${reason}`} ·{' '}
          <button
            type="button"
            className="cursor-pointer rounded-sm font-semibold underline outline-none focus-visible:ring-3 focus-visible:ring-ring"
            onClick={() => retryMessage(message.clientMsgId)}
          >
            {t('status.retry')}
          </button>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">{t('status.sending')}</p>
      )}
    </div>
  )
}
