import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'

import { GlassPanel } from '@/components/common/GlassPanel'
import { cn } from '@/lib/utils'

import { ChatView } from '../components/ChatView'
import { ConversationList } from '../components/ConversationList'

/** Màn chính: danh sách bên trái, khung chat bên phải; màn hẹp chỉ hiện một trong hai */
export function ChatPage() {
  const { t } = useTranslation('chat')
  const { conversationId } = useParams()

  return (
    <div className="flex h-full gap-4">
      <ConversationList activeId={conversationId} className={cn(conversationId && 'hidden md:flex')} />
      <GlassPanel className={cn('flex min-w-0 grow flex-col overflow-hidden', !conversationId && 'hidden md:flex')}>
        {conversationId ? (
          // key: đổi hội thoại thì bỏ nháp và vị trí cuộn, tránh gửi nhầm người
          <ChatView key={conversationId} id={conversationId} />
        ) : (
          <p className="m-auto p-6 text-center text-muted-foreground">{t('pick')}</p>
        )}
      </GlassPanel>
    </div>
  )
}
