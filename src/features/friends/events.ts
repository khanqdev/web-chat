import type { Handler } from '@/lib/realtime'
import { qk } from '@/lib/query-keys'
import type { FriendRequest, UserSummary } from '@/types/api'

import { patchRequests, refreshSearch } from './api'

/** Sự kiện friend.* (contract mục 3.3) vá cache TanStack Query */
export const friendEventHandlers: Record<string, Handler> = {
  'friend.requested': (data, qc) => {
    const request = data as FriendRequest
    // Cache chưa có thì lần tải đầu đã gồm lời mời này
    patchRequests(qc, 'incoming', (items) => (items.some((r) => r.id === request.id) ? items : [request, ...items]))
    void refreshSearch(qc)
  },
  'friend.accepted': (data, qc) => {
    const { user } = data as { user: UserSummary }
    patchRequests(qc, 'outgoing', (items) => items.filter((r) => r.to.id !== user.id))
    // Ngoại lệ có chủ ý: danh sách bạn bè sắp theo tên và phân trang cursor, chèn ở client chỉ đúng khi đã tải hết các trang
    void qc.invalidateQueries({ queryKey: qk.friends })
    void refreshSearch(qc)
  },
}
