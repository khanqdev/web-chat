import { create } from 'zustand'

import type { Outgoing } from '@/features/chat/logic'

// Tin đang gửi / gửi lỗi, chỉ trong bộ nhớ: tải lại trang là mất
type OutboxState = {
  items: Outgoing[]
  /** Đến thời điểm này (ISO) ô soạn tin bị khoá vì RATE_LIMITED */
  blockedUntil: string | null
}

export const useOutbox = create<OutboxState>()(() => ({ items: [], blockedUntil: null }))
