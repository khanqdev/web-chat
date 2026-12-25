import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { ListError, SkeletonRows } from '@/components/common/ListState'
import { UserAvatar } from '@/components/common/UserAvatar'
import { ApiError } from '@/lib/http'
import { publish } from '@/lib/realtime'
import { useConnection } from '@/stores/connection'
import { useSession } from '@/stores/session'

import { useConversation, useMembers, useMessages } from '../api'
import { replyRef } from '../logic'
import { Composer } from './Composer'
import { GroupPanel } from './GroupPanel'
import { MessageList } from './MessageList'

/** Tab đang hiện và đang được focus (điều kiện để tính "đã xem", M3-03) */
function useTabFocused() {
  const read = () => document.visibilityState === 'visible' && document.hasFocus()
  const [focused, setFocused] = useState(read)
  useEffect(() => {
    const update = () => setFocused(read())
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return focused
}

function Back() {
  const { t } = useTranslation('chat')
  return (
    <Link
      to="/"
      aria-label={t('back')}
      className="grid size-10 shrink-0 place-items-center rounded-xl outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring md:hidden"
    >
      <ArrowLeft className="size-5" />
    </Link>
  )
}

export function ChatView({ id }: { id: string }) {
  const { t } = useTranslation('chat')
  const conversation = useConversation(id)
  const messages = useMessages(id)
  const members = useMembers(id)
  const myId = useSession((s) => s.user?.id)
  const connected = useConnection((s) => s.status === 'connected')
  const focused = useTabFocused()
  const [replyId, setReplyId] = useState<string | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  // NOT_MEMBER khi tải lại: bị xoá lúc đang mất kết nối nên không nhận được conversation.removed
  const removed =
    !!conversation.data?.removed || (conversation.error instanceof ApiError && conversation.error.code === 'NOT_MEMBER')

  const loaded = messages.data?.pages.flatMap((p) => p.items)
  // Tin đang được trả lời bị thu hồi thì tự bỏ trích dẫn
  const replying = loaded?.find((m) => m.id === replyId && !m.recalled)
  const lastFromPeer = loaded?.reduce((max, m) => (m.sender?.id !== myId && m.seq > max ? m.seq : max), 0)

  useEffect(() => {
    if (!removed && connected && focused && lastFromPeer) publish('/app/messages.read', { conversationId: id, seq: lastFromPeer })
  }, [removed, connected, focused, lastFromPeer, id])

  if (conversation.isPending) {
    return (
      <div className="p-4">
        <SkeletonRows count={4} />
      </div>
    )
  }
  if (!conversation.data) {
    return (
      <div className="p-4">
        <Back />
        <ListError error={conversation.error} onRetry={() => void conversation.refetch()} />
      </div>
    )
  }

  const c = conversation.data
  const name = c.peer?.displayName ?? c.name ?? ''
  const group = c.type === 'group'
  const dissolved = c.status === 'dissolved'
  const readOnly = removed || dissolved
  const hasFiles = (e: React.DragEvent) => !readOnly && e.dataTransfer.types.includes('Files')

  return (
    <>
      <header className="flex h-17 shrink-0 items-center gap-3 border-b border-line px-3 md:px-5">
        <Back />
        <UserAvatar user={{ displayName: name, avatarUrl: c.peer?.avatarUrl ?? c.avatarUrl }} />
        <div className="min-w-0 grow">
          <h2 className="truncate font-semibold">{name}</h2>
          {group && !removed && <p className="text-[0.8125rem] text-muted-foreground">{t('group.members', { count: c.memberCount })}</p>}
        </div>
        {group && !removed && <GroupPanel conversation={c} />}
      </header>
      <div
        className="relative flex min-h-0 grow flex-col"
        onDragOver={(e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={(e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          setDragging(false)
          const dropped = [...e.dataTransfer.files]
          setFiles((current) => [...current, ...dropped])
        }}
      >
        <MessageList
          name={name}
          id={id}
          query={messages}
          group={group}
          members={members.data ?? []}
          readOnly={readOnly}
          onReply={(m) => setReplyId(m.id)}
        />
        {readOnly ? (
          <p role="status" className="shrink-0 border-t border-line p-4 text-center text-sm text-muted-foreground">
            {t(dissolved ? 'group.dissolvedNotice' : c.removed === 'left' ? 'group.leftNotice' : 'group.removedNotice')}
          </p>
        ) : (
          <Composer
            conversationId={id}
            replyTo={replying ? replyRef(replying) : null}
            onClearReply={() => setReplyId(null)}
            files={files}
            onFiles={setFiles}
          />
        )}
        {dragging && (
          <p className="pointer-events-none absolute inset-2 grid place-items-center rounded-2xl border-2 border-dashed border-primary bg-background/90 font-semibold">
            {t('attach.drop')}
          </p>
        )}
      </div>
    </>
  )
}
