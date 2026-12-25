import type { QueryClient, QueryKey } from '@tanstack/react-query'

import { qk } from '@/lib/query-keys'
import { useSession } from '@/stores/session'
import type { Message } from '@/types/api'

import { applyMessage, upsertMessage, type ConversationsData, type MessagesData } from './logic'

/** Sự kiện tới giữa lúc đang tải thì kết quả tải về có thể thiếu nó: huỷ và tải lại */
export function refetchIfFetching(qc: QueryClient, queryKey: QueryKey) {
  if (!qc.isFetching({ queryKey })) return
  void qc.cancelQueries({ queryKey }).then(() => qc.invalidateQueries({ queryKey }))
}

/** Đưa tin server đã lưu vào cache lịch sử và danh sách hội thoại (gọi nhiều lần không đổi kết quả) */
export function storeMessage(qc: QueryClient, message: Message) {
  const key = qk.messages(message.conversationId)
  qc.setQueryData<MessagesData>(key, (data) => data && upsertMessage(data, message))
  refetchIfFetching(qc, key)

  const myId = useSession.getState().user?.id ?? ''
  const list = qc.getQueryData<ConversationsData>(qk.conversations)
  const next = list && applyMessage(list, message, myId)
  if (next) {
    qc.setQueryData(qk.conversations, next)
    refetchIfFetching(qc, qk.conversations)
  } else {
    // Chưa có trong các trang đã tải
    void qc.invalidateQueries({ queryKey: qk.conversations })
  }
}
