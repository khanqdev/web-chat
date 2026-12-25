// Hàm thuần cho vá cache và hàng chờ gửi; chỉ `import type` để scripts/chat-logic.check.mjs chạy được bằng node
import type { Conversation, Member, Message, MessagePage, Page, ReactionType, ReplyRef } from '@/types/api'

export const MAX_CONTENT = 5000
export const MAX_IMAGES = 20
export const MAX_FILE_SIZE = 100 * 1024 * 1024
export const MAX_AVATAR_SIZE = 5 * 1024 * 1024
/** Chỉ các loại này được server trả inline; loại khác (kể cả svg) gửi dạng file */
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
/** Lỗi phía client: quá 10 giây không có ack */
export const ACK_TIMEOUT = 'ACK_TIMEOUT'

export type Outgoing = {
  clientMsgId: string
  conversationId: string
  content: string
  replyTo: ReplyRef | null
  createdAt: string
  /** Tin ảnh/file: giữ File để xem trước và tải lại khi thử lại */
  files?: File[]
  /** Có sau khi tải lên xong */
  fileIds?: string[]
  /** 0..1 khi đang tải lên */
  progress?: number
  /** uploading: đang tải file; queued: chờ tới lượt hoặc chờ có mạng; sending: đã gửi, chờ ack */
  status: 'uploading' | 'queued' | 'sending' | 'failed'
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

export const isImage = (file: { type: string }) => IMAGE_TYPES.includes(file.type)

/** Ảnh gom tối đa 20 cái một tin, mỗi file khác là một tin riêng (contract mục 2.6) */
export function splitFiles(files: File[]): File[][] {
  const images = files.filter(isImage)
  const groups: File[][] = []
  for (let i = 0; i < images.length; i += MAX_IMAGES) groups.push(images.slice(i, i + MAX_IMAGES))
  return [...groups, ...files.filter((f) => !isImage(f)).map((f) => [f])]
}

export const messageType = (files: File[] | undefined) => (!files ? 'text' : files.every(isImage) ? 'image' : 'file')

export function formatSize(bytes: number, lang: string) {
  const [value, unit] =
    bytes >= 1024 * 1024 ? [bytes / 1024 / 1024, 'megabyte'] : bytes >= 1024 ? [bytes / 1024, 'kilobyte'] : [bytes, 'byte']
  return new Intl.NumberFormat(lang, { style: 'unit', unit, maximumFractionDigits: 1 }).format(value)
}

/** Chữ xem trước của tin: chú thích, không có thì tên file */
const previewText = ({ content, attachments }: Message) => content?.slice(0, 100) || attachments?.[0]?.name || null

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
  const { id, seq, sender, type, recalled, createdAt } = message
  return moveToTop(data, {
    ...current,
    lastSeq: seq,
    updatedAt: createdAt,
    lastMessage: { id, seq, sender, type, recalled, createdAt, text: previewText(message) },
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

export const REACTIONS: Record<ReactionType, string> = { like: '👍', love: '❤️', haha: '😆', wow: '😮', sad: '😢', angry: '😡' }

const RECALL_WINDOW_MS = 24 * 60 * 60_000

export const canRecall = (message: Message, myId: string | undefined, now = Date.now()) =>
  !message.recalled && message.type !== 'system' && message.sender?.id === myId && now - Date.parse(message.createdAt) < RECALL_WINDOW_MS

export const replyRef = (message: Message): ReplyRef => {
  const { id, seq, sender, type } = message
  return { id, seq, sender, type, preview: previewText(message) }
}

export const mapMessages = (data: MessagesData, update: (m: Message) => Message): MessagesData => ({
  ...data,
  pages: data.pages.map((p) => ({ ...p, items: p.items.map(update) })),
})

/** message.recalled: xoá nội dung và cả phần trích dẫn trong các tin trả lời nó */
export const applyRecall = (data: MessagesData, messageId: string) =>
  mapMessages(data, (m) => {
    if (m.id === messageId) return { ...m, recalled: true, content: null, attachments: [], replyTo: null, reactions: {}, myReaction: null }
    return m.replyTo?.id === messageId ? { ...m, replyTo: { ...m.replyTo, preview: null } } : m
  })

export const recallPreview = (data: ConversationsData, conversationId: string, messageId: string) =>
  mapConversation(data, conversationId, (c) =>
    c.lastMessage?.id === messageId ? { ...c, lastMessage: { ...c.lastMessage, recalled: true, text: null } } : c,
  )

/** myReaction undefined: reaction của người khác, giữ nguyên của mình */
export const applyReaction = (
  data: MessagesData,
  messageId: string,
  reactions: Message['reactions'],
  myReaction?: ReactionType | null,
) =>
  mapMessages(data, (m) =>
    m.id === messageId ? { ...m, reactions, myReaction: myReaction === undefined ? m.myReaction : myReaction } : m,
  )

/** conversation.updated: thay tại chỗ; chỉ đưa lên đầu khi có tin mới hơn hoặc chưa có trong danh sách */
export function replaceConversation(data: ConversationsData, conversation: Conversation): ConversationsData {
  const current = data.pages.flatMap((p) => p.items).find((c) => c.id === conversation.id)
  if (!current || conversation.lastSeq > current.lastSeq) return moveToTop(data, conversation)
  return mapConversation(data, conversation.id, () => conversation)
}

export const removeConversation = (data: ConversationsData, id: string): ConversationsData => ({
  ...data,
  pages: data.pages.map((p) => ({ ...p, items: p.items.filter((c) => c.id !== id) })),
})

/**
 * Trạng thái tin cuối của mình trong nhóm: ai đã xem tới đó, nếu chưa ai thì đã nhận (bất kỳ ai) hay mới gửi.
 * Người vào nhóm sau tin đó không thấy tin nên không được tính.
 */
export function groupReceipt(message: Message, members: Member[], myId: string | undefined) {
  const others = members.filter((m) => m.user.id !== myId && Date.parse(m.joinedAt) <= Date.parse(message.createdAt))
  const readers = others.filter((m) => m.lastReadSeq >= message.seq)
  const status: 'delivered' | 'sent' = others.some((m) => m.lastDeliveredSeq >= message.seq) ? 'delivered' : 'sent'
  return { readers, status }
}
