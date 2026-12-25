import type { Transport } from '@/lib/realtime/client'
import { useSession } from '@/stores/session'

import { emit, subscribe } from './bus'
import { advance, incomingMessage, mockSend, removeMe } from './chat'
import { makeUser } from './data'
import { accept, addRequest, summary } from './db'

declare global {
  interface Window {
    /** Công cụ QA khi chạy với VITE_USE_MOCKS=true */
    mockRealtime?: {
      incomingRequest: () => void
      accepted: (name?: string) => void
      incomingMessage: (content?: string) => void
      removeMe: () => void
      drop: () => void
      restore: () => void
    }
  }
}

let counter = 0
const stranger = (name?: string) => makeUser(crypto.randomUUID().replaceAll('-', '').slice(0, 24), `guest${++counter}@webchat.test`, name ?? `Khách ${counter}`)

/** Transport giả thay cho STOMP: nhận sự kiện từ bus của MSW và cho QA ngắt/nối lại bằng window.mockRealtime */
export function createMockTransport(): Transport {
  let timer: ReturnType<typeof setTimeout> | undefined
  let off: (() => void) | undefined
  let dropped = false
  let deliver: ((type: string, data: unknown) => void) | undefined

  return {
    start({ onStatus, onEvent }) {
      dropped = false
      deliver = (type, data) => !dropped && onEvent({ type, ts: new Date().toISOString(), data })
      onStatus('connecting')
      timer = setTimeout(() => onStatus('connected'), 300)
      off = subscribe((event) => !dropped && onEvent(event))

      window.mockRealtime = {
        incomingMessage: (content) => {
          const me = useSession.getState().user
          if (me) incomingMessage(me, content)
        },
        removeMe: () => {
          const me = useSession.getState().user
          if (me) removeMe(me)
        },
        incomingRequest: () => {
          const me = useSession.getState().user
          if (!me) return
          const request = addRequest(stranger(), me)
          emit('friend.requested', request)
        },
        accepted: (name) => {
          const me = useSession.getState().user
          if (!me) return
          const other = stranger(name)
          accept(addRequest(me, other))
          emit('friend.accepted', { user: summary(other) })
        },
        drop: () => {
          dropped = true
          onStatus('disconnected')
        },
        restore: () => {
          dropped = false
          onStatus('connected')
        },
      }
    },
    send(destination, body) {
      const me = useSession.getState().user
      if (dropped || !me) return false
      // Mock không gửi push nên không cần biết tab đang xem gì
      if (destination === '/app/focus') return true
      const payload = body as { clientMsgId: string; conversationId: string; content: string; seq: number }
      // setTimeout giả lập độ trễ mạng
      setTimeout(() => {
        if (destination === '/app/messages.send') mockSend(me, payload, (data) => deliver?.('ack', data))
        else advance(me.id, payload.conversationId, payload.seq, destination.endsWith('.read') ? 'read' : 'delivered')
      }, 300)
      return true
    },
    stop() {
      clearTimeout(timer)
      off?.()
      delete window.mockRealtime
    },
  }
}
