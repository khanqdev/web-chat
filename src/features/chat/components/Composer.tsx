import { SendHorizontal, Smile } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useCountdown } from '@/hooks/use-countdown'
import { useOutbox } from '@/stores/outbox'

import { MAX_CONTENT } from '../logic'
import { sendMessage } from '../send'

// shortcut: bộ emoji cố định; thêm Frimousse khi cần tìm kiếm / đủ bộ (bàn phím emoji của hệ điều hành vẫn dùng được)
const EMOJIS = ['😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎', '🤔', '😅', '😢', '😭', '😡', '😴', '🥳', '😮', '👍', '👎', '👏', '🙏', '💪', '❤️', '🔥', '🎉']

const iconButton =
  'grid size-10 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50'

export function Composer({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation('chat')
  const [text, setText] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const locked = useCountdown(useOutbox((s) => s.blockedUntil))
  const canSend = text.trim().length > 0 && locked === 0

  const submit = () => {
    if (!canSend) return
    sendMessage(conversationId, text.trim())
    setText('')
    input.current?.focus()
  }

  return (
    <form
      className="shrink-0 px-3 pb-3 md:px-4 md:pb-4"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      {locked > 0 && (
        <p role="status" className="px-3 pb-2 text-[0.8125rem] text-danger">
          {t('locked', { seconds: locked })}
        </p>
      )}
      <div className="flex items-end gap-1.5 rounded-[1.75rem] border border-glass-border bg-glass-strong p-1.5 shadow-md focus-within:ring-3 focus-within:ring-ring">
        <Popover.Root>
          <Popover.Trigger type="button" aria-label={t('emoji')} className={`${iconButton} mb-0.5`}>
            <Smile className="size-5" />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              side="top"
              align="start"
              aria-label={t('emoji')}
              className="z-30 grid grid-cols-6 gap-1 rounded-2xl border border-line bg-popover p-2 shadow-lg backdrop-blur-xl"
              onCloseAutoFocus={(e) => {
                e.preventDefault()
                input.current?.focus()
              }}
            >
              {EMOJIS.map((emoji) => (
                <Popover.Close
                  key={emoji}
                  className="size-9 cursor-pointer rounded-lg text-xl outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring"
                  onClick={() => setText((v) => (v + emoji).slice(0, MAX_CONTENT))}
                >
                  {emoji}
                </Popover.Close>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <textarea
          ref={input}
          autoFocus
          rows={1}
          value={text}
          maxLength={MAX_CONTENT}
          aria-label={t('composer')}
          placeholder={t('placeholder')}
          className="field-sizing-content max-h-32 min-w-0 grow resize-none bg-transparent px-1.5 py-2.5 leading-6 text-base outline-none md:text-sm"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // isComposing: đang gõ dấu bằng bộ gõ thì Enter chỉ chốt chữ
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
            e.preventDefault()
            submit()
          }}
        />
        <button
          type="submit"
          aria-label={t('send')}
          disabled={!canSend}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-accent-gradient text-white outline-none focus-visible:ring-3 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <SendHorizontal className="size-4.5" />
        </button>
      </div>
    </form>
  )
}
