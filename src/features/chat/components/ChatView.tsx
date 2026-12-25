import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { ListError, SkeletonRows } from '@/components/common/ListState'
import { UserAvatar } from '@/components/common/UserAvatar'
import { publish } from '@/lib/realtime'
import { useConnection } from '@/stores/connection'
import { useSession } from '@/stores/session'

import { useConversation, useMembers, useMessages } from '../api'
import { Composer } from './Composer'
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
  const conversation = useConversation(id)
  const messages = useMessages(id)
  const members = useMembers(id)
  const myId = useSession((s) => s.user?.id)
  const connected = useConnection((s) => s.status === 'connected')
  const focused = useTabFocused()

  const lastFromPeer = messages.data?.pages
    .flatMap((p) => p.items)
    .reduce((max, m) => (m.sender?.id !== myId && m.seq > max ? m.seq : max), 0)

  useEffect(() => {
    if (connected && focused && lastFromPeer) publish('/app/messages.read', { conversationId: id, seq: lastFromPeer })
  }, [connected, focused, lastFromPeer, id])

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

  return (
    <>
      <header className="flex h-17 shrink-0 items-center gap-3 border-b border-line px-3 md:px-5">
        <Back />
        <UserAvatar user={{ displayName: name, avatarUrl: c.peer?.avatarUrl ?? c.avatarUrl }} />
        <h2 className="min-w-0 truncate font-semibold">{name}</h2>
      </header>
      <MessageList name={name} id={id} query={messages} peer={members.data?.find((m) => m.user.id !== myId)} />
      <Composer conversationId={id} />
    </>
  )
}
