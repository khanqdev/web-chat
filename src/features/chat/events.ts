import { publish, type Handler } from '@/lib/realtime'
import { qk } from '@/lib/query-keys'
import { useSession } from '@/stores/session'
import type { Conversation, Member, Message, MessageAck, ReactionType } from '@/types/api'

import { patchList, patchMessages, refetchIfFetching } from './cache'
import {
  applyMyRead,
  applyReaction,
  applyRecall,
  applyReceipt,
  moveToTop,
  recallPreview,
  removeConversation,
  replaceConversation,
  type ConversationsData,
} from './logic'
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
    // Được thêm lại vào nhóm: lịch sử đã tải trước đó không còn đúng
    if (qc.getQueryData<Conversation>(qk.conversation(conversation.id))?.removed) {
      void qc.resetQueries({ queryKey: qk.messages(conversation.id) })
      void qc.resetQueries({ queryKey: qk.members(conversation.id) })
    }
    qc.setQueryData(qk.conversation(conversation.id), conversation)
    // Hội thoại chưa có tin không nằm trong danh sách; message.new theo sau sẽ cập nhật
    qc.setQueryData<ConversationsData>(qk.conversations, (list) => list && moveToTop(list, conversation))
  },
  'conversation.updated': (data, qc) => {
    const conversation = data as Conversation
    qc.setQueryData(qk.conversation(conversation.id), conversation)
    patchList(qc, (list) => replaceConversation(list, conversation))
    void qc.invalidateQueries({ queryKey: qk.members(conversation.id) })
  },
  'conversation.removed': (data, qc) => {
    const { conversationId, reason } = data as { conversationId: string; reason: 'left' | 'removed' }
    qc.setQueryData<Conversation>(qk.conversation(conversationId), (c) => c && { ...c, removed: reason })
    patchList(qc, (list) => removeConversation(list, conversationId))
  },
  'message.recalled': (data, qc) => {
    const { conversationId, messageId } = data as { conversationId: string; messageId: string }
    patchMessages(qc, conversationId, (messages) => applyRecall(messages, messageId))
    patchList(qc, (list) => recallPreview(list, conversationId, messageId))
  },
  'reaction.updated': (data, qc) => {
    const { conversationId, messageId, reactions, userId, type } = data as {
      conversationId: string
      messageId: string
      reactions: Message['reactions']
      userId: string
      type: ReactionType | null
    }
    const mine = userId === useSession.getState().user?.id ? type : undefined
    patchMessages(qc, conversationId, (messages) => applyReaction(messages, messageId, reactions, mine))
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
