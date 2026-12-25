import { publish, type Handler } from '@/lib/realtime'
import { qk } from '@/lib/query-keys'
import { useSession } from '@/stores/session'
import type { Conversation, Member, Message, MessageAck } from '@/types/api'

import { refetchIfFetching } from './cache'
import { applyMyRead, applyReceipt, moveToTop, type ConversationsData } from './logic'
import { handleAck, settle } from './send'

type Receipt = { conversationId: string; userId: string; seq: number }

const receipt =
  (kind: 'delivered' | 'read'): Handler =>
  (data, qc) => {
    const { conversationId, userId, seq } = data as Receipt
    if (userId === useSession.getState().user?.id) {
      if (kind === 'read') {
        qc.setQueryData<ConversationsData>(qk.conversations, (list) => list && applyMyRead(list, conversationId, seq))
      }
      return
    }
    const key = qk.members(conversationId)
    qc.setQueryData<Member[]>(key, (members) => members && applyReceipt(members, userId, seq, kind))
    refetchIfFetching(qc, key)
  }

/** Sự kiện chat (contract mục 3.2, 3.3) vá cache TanStack Query */
export const chatEventHandlers: Record<string, Handler> = {
  ack: (data, qc) => handleAck(data as MessageAck, qc),
  'conversation.created': (data, qc) => {
    const conversation = data as Conversation
    qc.setQueryData(qk.conversation(conversation.id), conversation)
    // Hội thoại chưa có tin không nằm trong danh sách; message.new theo sau sẽ cập nhật
    qc.setQueryData<ConversationsData>(qk.conversations, (list) => list && moveToTop(list, conversation))
  },
  'message.new': (data, qc) => {
    const message = data as Message
    settle(qc, message)
    if (message.sender?.id !== useSession.getState().user?.id) {
      publish('/app/messages.delivered', { conversationId: message.conversationId, seq: message.seq })
    }
  },
  'delivery.updated': receipt('delivered'),
  'read.updated': receipt('read'),
}
