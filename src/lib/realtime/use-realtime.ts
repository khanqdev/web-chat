import type { QueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { queryClient } from '@/lib/query-client'
import { useConnection } from '@/stores/connection'
import { useSession } from '@/stores/session'

import { createStompTransport, type Transport } from './client'

export type Handler = (data: unknown, qc: QueryClient) => void

let active: Transport | undefined

/** SEND tới /app/*; false nếu chưa kết nối */
export const publish = (destination: string, body: unknown) => active?.send(destination, body) ?? false

async function loadTransport(): Promise<Transport> {
  // Mock chỉ nằm trong bundle khi bật VITE_USE_MOCKS (nhánh còn lại bị loại lúc build)
  if (import.meta.env.VITE_USE_MOCKS === 'true') return (await import('@/mocks/realtime')).createMockTransport()
  return createStompTransport()
}

/** Giữ kết nối realtime khi đã đăng nhập và chuyển sự kiện tới `handlers[type]` để vá cache */
export function useRealtime(handlers: Record<string, Handler>) {
  // Phụ thuộc vào việc có đăng nhập, không phụ thuộc giá trị token, nên refresh token không làm nối lại
  const signedIn = useSession((s) => !!s.accessToken)

  useEffect(() => {
    if (!signedIn) return
    let transport: Transport | undefined
    let cancelled = false

    void loadTransport().then((t) => {
      if (cancelled) return
      transport = active = t
      t.start({
        onStatus: (status) => {
          const { everConnected, setStatus } = useConnection.getState()
          // Nối lại sau khi mất kết nối: sự kiện đã lỡ không được phát lại nên tải lại dữ liệu đang hiển thị
          if (status === 'connected' && everConnected) void queryClient.invalidateQueries()
          setStatus(status)
        },
        onEvent: (event) => {
          try {
            handlers[event.type]?.(event.data, queryClient)
          } catch (error) {
            console.debug('[realtime] bỏ qua sự kiện lỗi', event.type, error)
          }
        },
      })
    })

    return () => {
      cancelled = true
      transport?.stop()
      active = undefined
      useConnection.getState().reset()
    }
  }, [signedIn, handlers])
}
