import type { Transport } from '@/lib/realtime/client'
import { useSession } from '@/stores/session'

import { emit, subscribe } from './bus'
import { makeUser } from './data'
import { accept, addRequest, summary } from './db'

declare global {
  interface Window {
    /** Công cụ QA khi chạy với VITE_USE_MOCKS=true */
    mockRealtime?: {
      incomingRequest: () => void
      accepted: (name?: string) => void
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

  return {
    start({ onStatus, onEvent }) {
      let dropped = false
      onStatus('connecting')
      timer = setTimeout(() => onStatus('connected'), 300)
      off = subscribe((event) => !dropped && onEvent(event))

      window.mockRealtime = {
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
    stop() {
      clearTimeout(timer)
      off?.()
      delete window.mockRealtime
    },
  }
}
