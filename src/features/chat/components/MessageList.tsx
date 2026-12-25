import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'

import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ListError, SkeletonRows } from '@/components/common/ListState'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/errors'
import { ApiError } from '@/lib/http'
import { clockTime, dayLabel } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useOutbox } from '@/stores/outbox'
import { useSession } from '@/stores/session'
import type { Member, Message, SystemEvent } from '@/types/api'

import { useReact, useRecall, type useMessages } from '../api'
import { ACK_TIMEOUT, groupReceipt, receiptStatus, type Outgoing } from '../logic'
import { cancelMessage, retryMessage } from '../send'
import { LocalFiles } from './Attachments'
import { mineBubble } from './bubbles'
import { MessageItem, Quote } from './MessageItem'

const GROUP_MS = 2 * 60_000

// shortcut: không ảo hoá danh sách; chuyển sang react-virtuoso nếu cuộn giật khi đã tải hàng nghìn tin
export function MessageList({
  id,
  name,
  query,
  group,
  members,
  readOnly,
  onReply,
}: {
  id: string
  name: string
  query: ReturnType<typeof useMessages>
  group: boolean
  members: Member[]
  readOnly: boolean
  onReply: (message: Message) => void
}) {
  const { t, i18n } = useTranslation('chat')
  const myId = useSession((s) => s.user?.id)
  const pending = useOutbox(useShallow((s) => s.items.filter((m) => m.conversationId === id)))
  const peer = members.find((m) => m.user.id !== myId)
  const react = useReact()
  const recall = useRecall()
  const [recallId, setRecallId] = useState<string | null>(null)
  const messages = query.data ? [...query.data.pages].reverse().flatMap((p) => p.items) : []
  const saved = new Set(messages.map((m) => m.clientMsgId))
  const unsent = pending.filter((m) => !saved.has(m.clientMsgId))
  const myLast = [...messages].reverse().find((m) => m.sender?.id === myId && m.type !== 'system' && !m.recalled)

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
            const day = dayLabel(m.createdAt, i18n.language)
            const newDay = !prev || dayLabel(prev.createdAt, i18n.language) !== day
            const dayDivider = newDay && (
              <p className="my-2 self-center rounded-xl bg-accent px-3 py-0.5 text-xs text-muted-foreground">{day}</p>
            )
            if (m.type === 'system') {
              return (
                <div key={m.id} className="flex flex-col gap-1">
                  {dayDivider}
                  {m.system && <SystemLine system={m.system} />}
                </div>
              )
            }
            const mine = m.sender?.id === myId
            // Gom tin liên tiếp của cùng người trong 2 phút: chỉ tin cuối hiện giờ và trạng thái
            const near = (a: Message, b: Message) =>
              a.sender?.id === b.sender?.id && Date.parse(b.createdAt) - Date.parse(a.createdAt) <= GROUP_MS
            const startsGroup = newDay || !prev || !near(prev, m)
            const endsGroup = !next || !near(m, next)
            const receipt = group && m.id === myLast?.id ? groupReceipt(m, members, myId) : null
            const status = !mine ? null : !group ? receiptStatus(m.seq, peer) : receipt && !receipt.readers.length ? receipt.status : null
            const theirGroup = group && !mine && m.sender
            return (
              <div key={m.id} className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}>
                {dayDivider}
                <div className={cn('flex w-full items-end gap-2', mine && 'justify-end')}>
                  {theirGroup && (endsGroup ? <UserAvatar user={m.sender!} size="sm" /> : <span className="w-8 shrink-0" />)}
                  <div className={cn('flex min-w-0 grow flex-col gap-1', mine ? 'items-end' : 'items-start')}>
                    {theirGroup && startsGroup && <p className="px-1 text-xs text-muted-foreground">{m.sender!.displayName}</p>}
                    <MessageItem
                      message={m}
                      myId={myId}
                      readOnly={readOnly}
                      onReply={() => onReply(m)}
                      onReact={(type) => react.mutate({ messageId: m.id, type })}
                      onRecall={() => setRecallId(m.id)}
                    />
                  </div>
                </div>
                {(endsGroup || receipt) && (
                  <p className={cn('mb-2 flex items-center gap-1.5 text-xs text-muted-foreground', theirGroup && 'pl-10')}>
                    <span>
                      <time dateTime={m.createdAt}>{clockTime(m.createdAt, i18n.language)}</time>
                      {status && ` · ${t(`status.${status}`)}`}
                    </span>
                    {receipt && receipt.readers.length > 0 && <Readers readers={receipt.readers} />}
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
      <ConfirmDialog
        open={recallId !== null}
        title={t('recall.title')}
        body={t('recall.body')}
        action={t('recall.action')}
        onCancel={() => setRecallId(null)}
        onConfirm={() => {
          if (recallId) recall.mutate(recallId)
          setRecallId(null)
        }}
      />
    </div>
  )
}

function SystemLine({ system }: { system: SystemEvent }) {
  const { t, i18n } = useTranslation('chat')
  const targets = new Intl.ListFormat(i18n.language).format(system.targets.map((u) => u.displayName))
  const { newName } = system.data
  const event = system.event === 'group.renamed' && !newName ? 'group.nameReset' : system.event
  return (
    <p className="my-1 self-center px-3 text-center text-xs text-muted-foreground">
      {t(`system.${event}`, { actor: system.actor.displayName, targets, newName, defaultValue: t('system.other') })}
    </p>
  )
}

function Readers({ readers }: { readers: Member[] }) {
  const { t } = useTranslation('chat')
  const names = readers.map((m) => m.user.displayName).join(', ')
  return (
    <span role="img" aria-label={t('seenBy', { names })} title={names} className="flex -space-x-1">
      {readers.slice(0, 5).map((m) => (
        <UserAvatar key={m.user.id} user={m.user} size="sm" className="size-4 text-[0.5rem]" />
      ))}
      {readers.length > 5 && <span className="pl-2">+{readers.length - 5}</span>}
    </span>
  )
}

function Unsent({ message }: { message: Outgoing }) {
  const { t } = useTranslation('chat')
  const failed = message.status === 'failed'
  const code = message.error?.code
  const reason = message.error && code !== ACK_TIMEOUT ? errorMessage(new ApiError(0, code!, message.error.details)) : null
  // File quá lớn, bị chặn hoặc sai loại thì gửi lại cũng vô ích
  const retryable = code !== 'FILE_TOO_LARGE' && code !== 'FILE_TYPE_BLOCKED' && code !== 'FILE_MISMATCH'
  const percent = Math.round((message.progress ?? 0) * 100)
  const linkButton = 'cursor-pointer rounded-sm font-semibold underline outline-none focus-visible:ring-3 focus-visible:ring-ring'

  return (
    <div className="flex flex-col items-end gap-1">
      <div className={cn(mineBubble, 'max-w-[min(28.75rem,85%)] opacity-60')}>
        {message.replyTo && <Quote reply={message.replyTo} mine />}
        {message.files && <LocalFiles files={message.files} />}
        {message.content}
      </div>
      {failed ? (
        <p role="alert" className="max-w-[85%] text-right text-xs text-danger">
          {t('status.failed')}
          {reason && `. ${reason}`}
          {retryable && (
            <>
              {' · '}
              <button type="button" className={linkButton} onClick={() => retryMessage(message.clientMsgId)}>
                {t('status.retry')}
              </button>
            </>
          )}
          {message.files && (
            <>
              {' · '}
              <button type="button" className={linkButton} onClick={() => cancelMessage(message.clientMsgId)}>
                {t('attach.discard')}
              </button>
            </>
          )}
        </p>
      ) : message.status === 'uploading' ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <progress className="h-1.5 w-32 accent-primary" max={100} value={percent} aria-label={t('attach.uploading')} />
          <span aria-hidden="true">{percent}%</span>
          <button type="button" className={linkButton} onClick={() => cancelMessage(message.clientMsgId)}>
            {t('attach.cancel')}
          </button>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">{t('status.sending')}</p>
      )}
    </div>
  )
}
