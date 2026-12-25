import { Reply, SmilePlus, Undo2 } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'
import type { Message, ReactionType, ReplyRef } from '@/types/api'

import { canRecall, REACTIONS } from '../logic'
import { Attachments } from './Attachments'
import { mineBubble, theirBubble } from './bubbles'

const REACTION_TYPES = Object.keys(REACTIONS) as ReactionType[]

const actionButton =
  'grid size-8 cursor-pointer place-items-center rounded-[0.625rem] outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring'

export function Quote({ reply, mine }: { reply: ReplyRef; mine: boolean }) {
  const { t } = useTranslation('chat')
  return (
    <blockquote className={cn('mb-1.5 rounded-xl px-2.5 py-1.5 text-[0.8125rem]', mine ? 'bg-white/20' : 'bg-accent')}>
      {reply.sender && <span className="block font-semibold">{reply.sender.displayName}</span>}
      {/* Có người gửi mà không có nội dung là tin đã thu hồi; không có cả hai là tin trước khi mình vào nhóm */}
      <span className={cn('line-clamp-2', reply.preview === null && 'italic')}>
        {reply.preview ?? t(reply.sender ? 'recalled' : 'reply.unavailable')}
      </span>
    </blockquote>
  )
}

export function MessageItem({
  message: m,
  myId,
  readOnly,
  onReply,
  onReact,
  onRecall,
}: {
  message: Message
  myId: string | undefined
  readOnly: boolean
  onReply: () => void
  onReact: (type: ReactionType | null) => void
  onRecall: () => void
}) {
  const { t } = useTranslation('chat')
  const mine = m.sender?.id === myId

  if (m.recalled) {
    return <div className={cn(mine ? mineBubble : theirBubble, 'italic opacity-70')}>{t('recalled')}</div>
  }

  const toggle = (type: ReactionType) => onReact(m.myReaction === type ? null : type)
  const shown = REACTION_TYPES.filter((type) => (m.reactions[type] ?? 0) > 0)
  const label = (type: ReactionType) => t(`reactions.${type}`)

  return (
    // tabIndex -1: chạm vào tin trên màn hình cảm ứng thì focus, nhờ đó hiện các nút thao tác
    <div tabIndex={-1} className={cn('group flex max-w-[min(34rem,95%)] items-center gap-1 outline-none', mine && 'flex-row-reverse')}>
      <div className={cn('flex min-w-0 flex-col', mine ? 'items-end' : 'items-start')}>
        <div className={mine ? mineBubble : theirBubble}>
          {m.replyTo && <Quote reply={m.replyTo} mine={mine} />}
          {m.attachments?.length > 0 && <Attachments items={m.attachments} mine={mine} />}
          {m.content}
        </div>
        {shown.length > 0 && (
          <div className="relative z-1 -mt-1.5 flex flex-wrap gap-1 px-2">
            {shown.map((type) => (
              <button
                key={type}
                type="button"
                disabled={readOnly}
                aria-pressed={m.myReaction === type}
                aria-label={t('reaction.chip', { name: label(type), count: m.reactions[type] })}
                onClick={() => toggle(type)}
                className={cn(
                  'cursor-pointer rounded-full border border-line bg-popover px-2 py-0.5 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:cursor-default',
                  m.myReaction === type && 'border-primary bg-primary/15',
                )}
              >
                {REACTIONS[type]} {m.reactions[type]}
              </button>
            ))}
          </div>
        )}
      </div>
      {!readOnly && (
        // shortcut: mỗi tin thêm vài điểm Tab; chuyển sang roving tabindex nếu người dùng bàn phím thấy chậm
        <div
          role="group"
          aria-label={t('actions')}
          className="pointer-events-none flex shrink-0 rounded-[0.875rem] border border-line bg-popover p-0.5 opacity-0 shadow-sm group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 has-[[data-state=open]]:opacity-100"
        >
          <button type="button" aria-label={t('reply.action')} className={actionButton} onClick={onReply}>
            <Reply className="size-4" />
          </button>
          <Popover.Root>
            <Popover.Trigger type="button" aria-label={t('reaction.action')} className={actionButton}>
              <SmilePlus className="size-4" />
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                side="top"
                aria-label={t('reaction.action')}
                className="z-30 flex gap-1 rounded-full border border-line bg-popover p-1.5 shadow-lg backdrop-blur-xl"
              >
                {REACTION_TYPES.map((type) => (
                  <Popover.Close
                    key={type}
                    aria-label={label(type)}
                    aria-pressed={m.myReaction === type}
                    onClick={() => toggle(type)}
                    className={cn(
                      'size-9 cursor-pointer rounded-full text-xl outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring',
                      m.myReaction === type && 'bg-primary/20',
                    )}
                  >
                    {REACTIONS[type]}
                  </Popover.Close>
                ))}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
          {canRecall(m, myId) && (
            <button type="button" aria-label={t('recall.action')} className={actionButton} onClick={onRecall}>
              <Undo2 className="size-4" />
            </button>
          )}
        </div>
      )}
    </div>
  )
}
