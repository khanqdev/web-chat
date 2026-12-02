import { Client, ReconnectionTimeMode } from '@stomp/stompjs'

import { refreshSession } from '@/lib/http'
import { useSession } from '@/stores/session'
import type { RealtimeEvent } from '@/types/api'

export type TransportStatus = 'connecting' | 'connected' | 'disconnected'

export type Transport = {
  start: (callbacks: { onStatus: (status: TransportStatus) => void; onEvent: (event: RealtimeEvent) => void }) => void
  stop: () => void
}

const wsUrl = () =>
  import.meta.env.VITE_WS_URL ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

/** Một kết nối STOMP tới /ws (contract mục 3); chỉ subscribe /user/queue/events ở S4 */
export function createStompTransport(): Transport {
  let client: Client | null = null

  return {
    start({ onStatus, onEvent }) {
      client = new Client({
        brokerURL: wsUrl(),
        heartbeatIncoming: 10_000,
        heartbeatOutgoing: 10_000,
        reconnectDelay: 1000,
        reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
        maxReconnectDelay: 30_000,
        // Token đọc lại ở mỗi lần kết nối nên lần nối lại sau refresh dùng token mới; không đưa token lên URL
        beforeConnect: (c) => {
          c.connectHeaders = { Authorization: `Bearer ${useSession.getState().accessToken}` }
        },
        onConnect: () => {
          onStatus('connected')
          client?.subscribe('/user/queue/events', (message) => {
            try {
              onEvent(JSON.parse(message.body) as RealtimeEvent)
            } catch {
              // frame không phải JSON hợp lệ: bỏ qua
            }
          })
        },
        onWebSocketClose: () => onStatus('disconnected'),
        onWebSocketError: () => onStatus('disconnected'),
        onStompError: (frame) => {
          onStatus('disconnected')
          const code = frame.headers.message
          // Refresh lỗi thì refreshSession đã xoá phiên: AppShell sẽ đưa về /login
          if (code === 'TOKEN_EXPIRED' || code === 'UNAUTHORIZED') void refreshSession().catch(() => undefined)
        },
      })
      onStatus('connecting')
      client.activate()
    },
    stop() {
      void client?.deactivate()
      client = null
    },
  }
}
