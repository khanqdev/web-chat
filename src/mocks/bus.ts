import type { RealtimeEvent } from '@/types/api'

// Kênh nội bộ để handler REST của MSW phát sự kiện realtime giả tới transport mock
const listeners = new Set<(event: RealtimeEvent) => void>()

export const subscribe = (fn: (event: RealtimeEvent) => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export const emit = (type: string, data: unknown) =>
  listeners.forEach((fn) => fn({ type, ts: new Date().toISOString(), data }))
