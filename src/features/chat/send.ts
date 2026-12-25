// Gửi tin qua STOMP và đồng bộ hàng chờ với trạng thái kết nối
import type { QueryClient } from '@tanstack/react-query'

import { ApiError } from '@/lib/http'
import { publish } from '@/lib/realtime'
import { qk } from '@/lib/query-keys'
import { useConnection } from '@/stores/connection'
import { useOutbox } from '@/stores/outbox'
import { useSession } from '@/stores/session'
import type { Message, MessageAck, ReplyRef } from '@/types/api'

import { storeMessage } from './cache'
import {
  ACK_TIMEOUT,
  failMessage,
  messageType,
  nextToSend,
  requeueSending,
  requeueTimedOut,
  splitFiles,
  type Outgoing,
} from './logic'
import { uploadFile } from './upload'

const ACK_TIMEOUT_MS = 10_000
const timers = new Map<string, ReturnType<typeof setTimeout>>()
const uploads = new Map<string, AbortController>()
/** Tải lên lần lượt từng tin để không chạm giới hạn request của API */
let uploadQueue = Promise.resolve()

function clearTimer(clientMsgId: string) {
  clearTimeout(timers.get(clientMsgId))
  timers.delete(clientMsgId)
}

const setItems = (update: (items: Outgoing[]) => Outgoing[]) => useOutbox.setState((s) => ({ items: update(s.items) }))

function flush() {
  if (useConnection.getState().status !== 'connected') return
  for (const item of nextToSend(useOutbox.getState().items)) {
    const { clientMsgId, conversationId, content, replyTo, files, fileIds } = item
    const sent = publish('/app/messages.send', {
      clientMsgId,
      conversationId,
      type: messageType(files),
      content: content || null,
      attachmentFileIds: fileIds ?? [],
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

const patchItem = (clientMsgId: string, patch: Partial<Outgoing>) =>
  setItems((items) => items.map((m) => (m.clientMsgId === clientMsgId ? { ...m, ...patch } : m)))

function upload(clientMsgId: string, files: File[]) {
  // Đăng ký ngay để huỷ được cả khi còn đang chờ lượt
  const controller = new AbortController()
  uploads.set(clientMsgId, controller)
  uploadQueue = uploadQueue.then(() => runUpload(clientMsgId, files, controller))
}

/** Không bao giờ reject để hàng đợi không bị đứt */
async function runUpload(clientMsgId: string, files: File[], controller: AbortController) {
  if (controller.signal.aborted) return
  const total = files.reduce((sum, f) => sum + f.size, 0) || 1
  try {
    const fileIds: string[] = []
    let done = 0
    for (const file of files) {
      const { fileId } = await uploadFile(file, 'attachment', controller.signal, (fraction) =>
        patchItem(clientMsgId, { progress: (done + fraction * file.size) / total }),
      )
      fileIds.push(fileId)
      done += file.size
    }
    patchItem(clientMsgId, { fileIds, status: 'queued', progress: undefined })
    flush()
  } catch (error) {
    if (controller.signal.aborted) return
    const { code, details } = error instanceof ApiError ? error : { code: 'INTERNAL_ERROR', details: {} }
    setItems((items) => failMessage(items, clientMsgId, { code, details }))
  } finally {
    if (uploads.get(clientMsgId) === controller) uploads.delete(clientMsgId)
  }
}

function enqueue(conversationId: string, content: string, replyTo: ReplyRef | null, files?: File[]) {
  const clientMsgId = crypto.randomUUID()
  const item: Outgoing = {
    clientMsgId,
    conversationId,
    content,
    replyTo,
    files,
    createdAt: new Date().toISOString(),
    status: files ? 'uploading' : 'queued',
  }
  setItems((items) => [...items, item])
  if (files) upload(clientMsgId, files)
  else flush()
}

export const sendMessage = (conversationId: string, content: string, replyTo: ReplyRef | null = null) =>
  enqueue(conversationId, content, replyTo)

/** Chú thích và trích dẫn đi theo tin đầu tiên */
export function sendFiles(conversationId: string, files: File[], caption: string, replyTo: ReplyRef | null = null) {
  splitFiles(files).forEach((group, i) => enqueue(conversationId, i ? '' : caption, i ? null : replyTo, group))
}

export function retryMessage(clientMsgId: string) {
  const item = useOutbox.getState().items.find((m) => m.clientMsgId === clientMsgId)
  if (!item) return
  const reupload = item.files && !item.fileIds
  patchItem(clientMsgId, { status: reupload ? 'uploading' : 'queued', error: undefined, progress: undefined })
  if (reupload) upload(clientMsgId, item.files!)
  else flush()
}

/** Huỷ tải lên, hoặc bỏ tin gửi lỗi */
export function cancelMessage(clientMsgId: string) {
  uploads.get(clientMsgId)?.abort()
  uploads.delete(clientMsgId)
  setItems((items) => items.filter((m) => m.clientMsgId !== clientMsgId))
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
  // Nhóm vừa bị giải tán mà chưa nhận được sự kiện: tải lại để khoá ô soạn tin
  const conversationId = useOutbox.getState().items.find((m) => m.clientMsgId === ack.clientMsgId)?.conversationId
  if (ack.error.code === 'CONVERSATION_DISSOLVED' && conversationId) {
    void qc.invalidateQueries({ queryKey: qk.conversation(conversationId) })
  }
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
  if (!prev.accessToken || state.accessToken) return
  uploads.forEach((c) => c.abort())
  useOutbox.setState({ items: [], blockedUntil: null })
})
