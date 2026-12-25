import { Client, ReconnectionTimeMode } from '@stomp/stompjs'

import { refreshSession } from '@/lib/http'
import { useSession } from '@/stores/session'
import type { RealtimeEvent } from '@/types/api'

export type TransportStatus = 'connecting' | 'connected' | 'disconnected'

export type Transport = {
  start: (callbacks: { onStatus: (status: TransportStatus) => void; onEvent: (event: RealtimeEvent) => void }) => void
  /** false nếu đang mất kết nối (không xếp hàng ở đây) */
  send: (destination: string, body: unknown) => boolean
  stop: () => void
}

const wsUrl = () =>
  import.meta.env.VITE_WS_URL ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

/** Một kết nối STOMP tới /ws (contract mục 3); acks được đưa vào cùng luồng sự kiện với type 'ack' */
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
          const listen = (destination: string, toEvent: (body: unknown) => RealtimeEvent) =>
            client?.subscribe(destination, (message) => {
              try {
                onEvent(toEvent(JSON.parse(message.body)))
              } catch {
                // frame không phải JSON hợp lệ: bỏ qua
              }
            })
          listen('/user/queue/events', (body) => body as RealtimeEvent)
          listen('/user/queue/acks', (data) => ({ type: 'ack', ts: new Date().toISOString(), data }))
          // Báo sau khi đã subscribe để tin gửi ngay không mất ack
          onStatus('connected')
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
    send(destination, body) {
      if (!client?.connected) return false
      client.publish({ destination, body: JSON.stringify(body) })
      return true
    },
    stop() {
      void client?.deactivate()
      client = null
    },
  }
}
