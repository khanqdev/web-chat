import { useEffect } from 'react'
import { useMatch } from 'react-router'

import { useTabFocused } from '@/hooks/use-tab-focused'
import { publish } from '@/lib/realtime'
import { useConnection } from '@/stores/connection'

import { useConversations } from '../api'

/** Đặt trong khung đã đăng nhập: số chưa đọc trên tiêu đề tab (M6-02) và /app/focus (M6-01) */
export function ChatPresence() {
  const openId = useMatch('/c/:conversationId')?.params.conversationId
  const focused = useTabFocused()
  const connected = useConnection((s) => s.status === 'connected')
  const { data } = useConversations()
  // shortcut: chỉ cộng các trang đã tải (20 hội thoại mới nhất mỗi trang); cần tổng từ server nếu có người bỏ dở nhiều hơn thế
  const unread = data?.pages.flatMap((p) => p.items).reduce((sum, c) => sum + c.me.unreadCount, 0) ?? 0

  // `connected` đổi lại thành true sau khi nối lại nên server nhận lại trạng thái
  useEffect(() => {
    if (connected) publish('/app/focus', { conversationId: (focused && openId) || null })
  }, [connected, focused, openId])

  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) Web Chat` : 'Web Chat'
    return () => {
      document.title = 'Web Chat'
    }
  }, [unread])

  return null
}
