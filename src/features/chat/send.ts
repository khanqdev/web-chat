// Gửi tin qua STOMP và đồng bộ hàng chờ với trạng thái kết nối
import type { QueryClient } from '@tanstack/react-query'

import { publish } from '@/lib/realtime'
import { useConnection } from '@/stores/connection'
import { useOutbox } from '@/stores/outbox'
import { useSession } from '@/stores/session'
import type { Message, MessageAck, ReplyRef } from '@/types/api'

import { storeMessage } from './cache'
import { ACK_TIMEOUT, failMessage, nextToSend, requeueSending, requeueTimedOut, type Outgoing } from './logic'

const ACK_TIMEOUT_MS = 10_000
const timers = new Map<string, ReturnType<typeof setTimeout>>()

function clearTimer(clientMsgId: string) {
  clearTimeout(timers.get(clientMsgId))
  timers.delete(clientMsgId)
}

const setItems = (update: (items: Outgoing[]) => Outgoing[]) => useOutbox.setState((s) => ({ items: update(s.items) }))

function flush() {
  if (useConnection.getState().status !== 'connected') return
  for (const item of nextToSend(useOutbox.getState().items)) {
    const { clientMsgId, conversationId, content, replyTo } = item
    const sent = publish('/app/messages.send', {
      clientMsgId,
      conversationId,
      type: 'text',
      content,
      attachmentFileIds: [],
      replyToId: replyTo?.id ?? null,
    })
    if (!sent) return
    setItems((items) => items.map((m) => (m.clientMsgId === clientMsgId ? { ...m, status: 'sending' } : m)))
    timers.set(
      clientMsgId,
      setTimeout(() => {
        setItems((items) => failMessage(items, clientMsgId, { code: ACK_TIMEOUT }))
        flush()
      }, ACK_TIMEOUT_MS),
    )
  }
}

export function sendMessage(conversationId: string, content: string, replyTo: ReplyRef | null = null) {
  const item: Outgoing = {
    clientMsgId: crypto.randomUUID(),
    conversationId,
    content,
    replyTo,
    createdAt: new Date().toISOString(),
    status: 'queued',
  }
  setItems((items) => [...items, item])
  flush()
}

export function retryMessage(clientMsgId: string) {
  setItems((items) => items.map((m) => (m.clientMsgId === clientMsgId ? { ...m, status: 'queued', error: undefined } : m)))
  flush()
}

/** Server đã lưu tin (ack ok hoặc message.new của chính mình): bỏ khỏi hàng chờ, gửi tin kế */
export function settle(qc: QueryClient, message: Message) {
  storeMessage(qc, message)
  if (!message.clientMsgId || message.sender?.id !== useSession.getState().user?.id) return
  clearTimer(message.clientMsgId)
  setItems((items) => items.filter((m) => m.clientMsgId !== message.clientMsgId))
  flush()
}

export function handleAck(ack: MessageAck, qc: QueryClient) {
  if (ack.ok) return settle(qc, ack.message)
  clearTimer(ack.clientMsgId)
  setItems((items) => failMessage(items, ack.clientMsgId, ack.error))
  const retryAfterSec = Number(ack.error.details?.retryAfterSec ?? 0)
  if (ack.error.code === 'RATE_LIMITED' && retryAfterSec > 0) {
    useOutbox.setState({ blockedUntil: new Date(Date.now() + retryAfterSec * 1000).toISOString() })
  }
  flush()
}

useConnection.subscribe((state, prev) => {
  if (state.status === prev.status) return
  if (state.status === 'connected') {
    setItems(requeueTimedOut)
    flush()
  } else {
    timers.forEach((_, id) => clearTimer(id))
    setItems(requeueSending)
  }
})

// Đăng xuất: bỏ tin chưa gửi để không bị gửi dưới tài khoản kế tiếp
useSession.subscribe((state, prev) => {
  if (prev.accessToken && !state.accessToken) useOutbox.setState({ items: [], blockedUntil: null })
})
