// Hàm thuần cho vá cache và hàng chờ gửi; chỉ `import type` để scripts/chat-logic.check.mjs chạy được bằng node
import type { Conversation, Member, Message, MessagePage, Page } from '@/types/api'

export const MAX_CONTENT = 5000
/** Lỗi phía client: quá 10 giây không có ack */
export const ACK_TIMEOUT = 'ACK_TIMEOUT'

export type Outgoing = {
  clientMsgId: string
  conversationId: string
  content: string
  createdAt: string
  /** queued: chờ tới lượt hoặc chờ có mạng; sending: đã gửi, chờ ack */
  status: 'queued' | 'sending' | 'failed'
  error?: { code: string; details?: Record<string, unknown> }
}

/** Gửi tuần tự trong từng hội thoại: tin queued đầu tiên của mỗi hội thoại chưa có tin đang chờ ack */
export function nextToSend(items: Outgoing[]): Outgoing[] {
  const busy = new Set(items.filter((m) => m.status === 'sending').map((m) => m.conversationId))
  return items.filter((m) => {
    if (m.status !== 'queued' || busy.has(m.conversationId)) return false
    busy.add(m.conversationId)
    return true
  })
}

export function failMessage(items: Outgoing[], clientMsgId: string, error: NonNullable<Outgoing['error']>): Outgoing[] {
  return items.map((m) => {
    // Bị giới hạn tốc độ: các tin đang chờ phía sau cũng sẽ bị từ chối, dừng luôn để không lệch thứ tự
    const hit = m.clientMsgId === clientMsgId || (error.code === 'RATE_LIMITED' && m.status === 'queued')
    return hit ? { ...m, status: 'failed', error } : m
  })
}

/** Mất kết nối: tin đang chờ ack được gửi lại (cùng clientMsgId nên server không tạo trùng) */
export const requeueSending = (items: Outgoing[]): Outgoing[] =>
  items.map((m) => (m.status === 'sending' ? { ...m, status: 'queued' } : m))

/** Có mạng lại: tự gửi lại cả những tin đã quá hạn chờ ack (M3-12) */
export const requeueTimedOut = (items: Outgoing[]): Outgoing[] =>
  items.map((m) => (m.error?.code === ACK_TIMEOUT ? { ...m, status: 'queued', error: undefined } : m))

export type MessagesData = { pages: MessagePage[]; pageParams: unknown[] }

/** pages[0] là trang mới nhất. seq không nhất thiết liên tục */
export function upsertMessage(data: MessagesData, message: Message): MessagesData {
  if (data.pages.some((p) => p.items.some((m) => m.id === message.id))) return data
  const [newest, ...older] = data.pages
  const items = [...newest.items, message].sort((a, b) => a.seq - b.seq)
  return { ...data, pages: [{ ...newest, items }, ...older] }
}

export type ConversationsData = { pages: Page<Conversation>[]; pageParams: unknown[] }

function mapConversation(data: ConversationsData, id: string, update: (c: Conversation) => Conversation): ConversationsData {
  return { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map((c) => (c.id === id ? update(c) : c)) })) }
}

/** Đưa hội thoại lên đầu trang đầu */
export function moveToTop(data: ConversationsData, conversation: Conversation): ConversationsData {
  const [first, ...rest] = data.pages.map((p) => ({ ...p, items: p.items.filter((c) => c.id !== conversation.id) }))
  return { ...data, pages: [{ ...first, items: [conversation, ...first.items] }, ...rest] }
}

/** message.new hoặc ack: cập nhật xem trước, chưa đọc và thứ tự. null nếu hội thoại chưa có trong danh sách */
export function applyMessage(data: ConversationsData, message: Message, myId: string): ConversationsData | null {
  const current = data.pages.flatMap((p) => p.items).find((c) => c.id === message.conversationId)
  if (!current) return null
  if (message.seq <= current.lastSeq) return data

  const lastReadSeq = message.sender?.id === myId ? message.seq : current.me.lastReadSeq
  const { id, seq, sender, type, recalled, createdAt, content } = message
  return moveToTop(data, {
    ...current,
    lastSeq: seq,
    updatedAt: createdAt,
    lastMessage: { id, seq, sender, type, recalled, createdAt, text: content?.slice(0, 100) ?? null },
    me: { ...current.me, lastReadSeq, unreadCount: Math.max(0, seq - lastReadSeq) },
  })
}

/** read.updated của chính mình (từ tab hoặc thiết bị khác) */
export const applyMyRead = (data: ConversationsData, conversationId: string, seq: number) =>
  mapConversation(data, conversationId, (c) => {
    const lastReadSeq = Math.max(c.me.lastReadSeq, seq)
    return { ...c, me: { ...c.me, lastReadSeq, unreadCount: Math.max(0, c.lastSeq - lastReadSeq) } }
  })

/** delivery.updated / read.updated của thành viên: chỉ tiến, đã xem kéo theo đã nhận */
export function applyReceipt(members: Member[], userId: string, seq: number, kind: 'delivered' | 'read'): Member[] {
  return members.map((m) =>
    m.user.id !== userId
      ? m
      : {
          ...m,
          lastDeliveredSeq: Math.max(m.lastDeliveredSeq, seq),
          lastReadSeq: kind === 'read' ? Math.max(m.lastReadSeq, seq) : m.lastReadSeq,
        },
  )
}

export function receiptStatus(seq: number, peer: Member | undefined): 'read' | 'delivered' | 'sent' {
  if (peer && peer.lastReadSeq >= seq) return 'read'
  if (peer && peer.lastDeliveredSeq >= seq) return 'delivered'
  return 'sent'
}
