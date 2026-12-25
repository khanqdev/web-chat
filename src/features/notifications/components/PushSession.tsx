import { useEffect } from 'react'
import { useNavigate } from 'react-router'

import { usePushStatus } from '../api'

/** Đặt trong khung đã đăng nhập: đồng bộ đăng ký push và mở hội thoại khi bấm thông báo */
export function PushSession() {
  const navigate = useNavigate()
  usePushStatus()

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const open = ({ data }: MessageEvent) => {
      const message = data as { type?: string; conversationId?: unknown } | null
      if (message?.type === 'open-conversation' && typeof message.conversationId === 'string') {
        void navigate(`/c/${encodeURIComponent(message.conversationId)}`)
      }
    }
    navigator.serviceWorker.addEventListener('message', open)
    navigator.serviceWorker.startMessages()
    return () => navigator.serviceWorker.removeEventListener('message', open)
  }, [navigate])

  return null
}
