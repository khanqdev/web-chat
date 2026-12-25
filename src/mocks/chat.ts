import { delay, http, HttpResponse } from 'msw'

import type { Conversation, Me, Message, UserSummary } from '@/types/api'

import { emit } from './bus'
import { demoUser } from './data'
import { areFriends, friendsOf, summary, userByEmail, userById } from './db'
import { BASE, error, sessionUser } from './util'

// Dữ liệu chat của MSW: trong bộ nhớ, tải lại trang là mất.
// Cách thử: mai@webchat.test -> MESSAGING_RESTRICTED; tin "/fail" không có ack; quá 20 tin/10 giây -> RATE_LIMITED

type Participant = { userId: string; lastReadSeq: number; lastDeliveredSeq: number }
type Chat = { id: string; participants: Participant[]; messages: Message[]; updatedAt: string }

const chats: Chat[] = []
const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 24)

const findChat = (a: string, b: string) =>
  chats.find((c) => c.participants.some((p) => p.userId === a) && c.participants.some((p) => p.userId === b))
const participant = (chat: Chat, userId: string) => chat.participants.find((p) => p.userId === userId)!
const peerOf = (chat: Chat, myId: string): UserSummary => {
  const other = chat.participants.find((p) => p.userId !== myId)!
  return summary(userById(other.userId)!)
}
const lastSeq = (chat: Chat) => chat.messages.at(-1)?.seq ?? 0

function toConversation(chat: Chat, myId: string): Conversation {
  const last = chat.messages.at(-1)
  const { lastReadSeq } = participant(chat, myId)
  return {
    id: chat.id,
    type: 'direct',
    name: null,
    avatarUrl: null,
    peer: peerOf(chat, myId),
    memberCount: 2,
    lastMessage: last
      ? { id: last.id, seq: last.seq, sender: last.sender, type: last.type, recalled: false, createdAt: last.createdAt, text: last.content!.slice(0, 100) }
      : null,
    lastSeq: lastSeq(chat),
    me: { lastReadSeq, unreadCount: lastSeq(chat) - lastReadSeq, mutedUntil: null },
    status: 'active',
    updatedAt: chat.updatedAt,
  }
}

function append(chat: Chat, sender: Me, content: string, clientMsgId: string | null, at = Date.now()): Message {
  const message: Message = {
    id: newId(),
    conversationId: chat.id,
    seq: lastSeq(chat) + 1,
    clientMsgId,
    sender: summary(sender),
    type: 'text',
    content,
    recalled: false,
    createdAt: new Date(at).toISOString(),
  }
  chat.messages.push(message)
  chat.updatedAt = message.createdAt
  const mine = participant(chat, sender.id)
  mine.lastReadSeq = mine.lastDeliveredSeq = message.seq
  return message
}

function createChat(a: string, b: string): Chat {
  const chat: Chat = {
    id: newId(),
    participants: [a, b].map((userId) => ({ userId, lastReadSeq: 0, lastDeliveredSeq: 0 })),
    messages: [],
    updatedAt: new Date().toISOString(),
  }
  chats.push(chat)
  return chat
}

export function advance(myId: string, conversationId: string, seq: number, kind: 'delivered' | 'read') {
  const chat = chats.find((c) => c.id === conversationId)
  const mine = chat?.participants.find((p) => p.userId === myId)
  if (!chat || !mine) return
  const next = Math.min(seq, lastSeq(chat))
  const field = kind === 'read' ? 'lastReadSeq' : 'lastDeliveredSeq'
  if (next <= mine[field]) return
  mine[field] = next
  if (kind === 'read') mine.lastDeliveredSeq = Math.max(mine.lastDeliveredSeq, next)
  emit(`${kind === 'read' ? 'read' : 'delivery'}.updated`, { conversationId, userId: myId, seq: next })
}

/** Người kia gửi tin tới người dùng đang đăng nhập */
function receive(chat: Chat, me: Me, content: string) {
  emit('message.new', append(chat, userById(peerOf(chat, me.id).id)!, content, null))
}

export function incomingMessage(me: Me, content = 'Tin nhắn thử từ người kia') {
  const chat = chats.find((c) => c.participants.some((p) => p.userId === me.id))
  if (chat) receive(chat, me, content)
}

const restricted = (userId: string) => userById(userId)?.email === 'mai@webchat.test'
const sentAt: number[] = []
let blockedUntil = 0

/** /app/messages.send của mock: trả ack rồi giả lập người kia nhận, xem và trả lời */
export function mockSend(
  me: Me,
  body: { clientMsgId: string; conversationId: string; content: string },
  ack: (data: unknown) => void,
) {
  const { clientMsgId, conversationId } = body
  const content = body.content.trim()
  if (content === '/fail') return
  const fail = (code: string, details?: Record<string, unknown>) => ack({ clientMsgId, ok: false, error: { code, details } })

  const chat = chats.find((c) => c.id === conversationId)
  if (!chat) return fail('NOT_FOUND')
  if (!chat.participants.some((p) => p.userId === me.id)) return fail('NOT_MEMBER')
  const existing = chat.messages.find((m) => m.clientMsgId === clientMsgId)
  if (existing) return ack({ clientMsgId, ok: true, message: existing })
  if (restricted(peerOf(chat, me.id).id)) return fail('MESSAGING_RESTRICTED')
  if (!content || content.length > 5000) return fail('VALIDATION_FAILED')

  const now = Date.now()
  while (sentAt.length && now - sentAt[0] > 10_000) sentAt.shift()
  if (blockedUntil <= now && sentAt.length >= 20) blockedUntil = now + 30_000
  if (blockedUntil > now) return fail('RATE_LIMITED', { retryAfterSec: Math.ceil((blockedUntil - now) / 1000) })
  sentAt.push(now)

  const first = chat.messages.length === 0
  const message = append(chat, me, content, clientMsgId)
  const peerId = peerOf(chat, me.id).id
  ack({ clientMsgId, ok: true, message })
  if (first) emit('conversation.created', toConversation(chat, me.id))
  emit('message.new', message)
  setTimeout(() => advance(peerId, chat.id, message.seq, 'delivered'), 1000)
  setTimeout(() => advance(peerId, chat.id, message.seq, 'read'), 2500)
  setTimeout(() => receive(chat, me, `Mình nhận được rồi: "${content.slice(0, 40)}"`), 4000)
}

function seed() {
  const [an, bao, chau] = friendsOf(demoUser.id)
  const min = 60_000
  const talk = (friend: Me, lines: [boolean, string][], endedAgo: number) => {
    const chat = createChat(demoUser.id, friend.id)
    lines.forEach(([mine, text], i) =>
      append(chat, mine ? demoUser : friend, text, mine ? newId() : null, Date.now() - endedAgo - (lines.length - 1 - i) * 3 * min),
    )
    return chat
  }
  // 70 tin để thử cuộn lên tải lịch sử
  talk(an, Array.from({ length: 70 }, (_, i): [boolean, string] => [i % 3 === 0, `Tin số ${i + 1}`]), 2 * min)
  const unread = talk(bao, [[true, 'Mai họp lúc mấy giờ?'], [false, 'Tối nay mình báo nhé'], [false, 'Khoảng 8 giờ được không?']], 30 * min)
  participant(unread, demoUser.id).lastReadSeq = 1
  talk(chau, [[false, 'Cuối tuần đi cà phê không?'], [true, 'Đi chứ 👍']], 26 * 60 * min)
  const mai = userByEmail('mai@webchat.test')!
  talk(mai, [[false, 'Chào bạn, mình chỉ nhận tin từ bạn bè']], 3 * 24 * 60 * min)
}
seed()

/** Hội thoại của người đang gọi, hoặc mã lỗi theo thiết kế S5 */
function mine(request: Request, id: string) {
  const me = sessionUser(request)
  if (!me) return { fail: error(401, 'UNAUTHORIZED') }
  const chat = chats.find((c) => c.id === id)
  if (!chat) return { fail: error(404, 'NOT_FOUND') }
  if (!chat.participants.some((p) => p.userId === me.id)) return { fail: error(403, 'NOT_MEMBER') }
  return { me, chat }
}

export const chatHandlers = [
  http.get(`${BASE}/conversations`, async ({ request }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return error(401, 'UNAUTHORIZED')
    const url = new URL(request.url)
    const start = Number(url.searchParams.get('cursor') ?? 0)
    const limit = Number(url.searchParams.get('limit') ?? 20)
    const list = chats
      .filter((c) => c.messages.length && c.participants.some((p) => p.userId === me.id))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return HttpResponse.json({
      items: list.slice(start, start + limit).map((c) => toConversation(c, me.id)),
      nextCursor: start + limit < list.length ? String(start + limit) : null,
    })
  }),

  http.post(`${BASE}/conversations/direct`, async ({ request }) => {
    await delay(300)
    const me = sessionUser(request)
    if (!me) return error(401, 'UNAUTHORIZED')
    const { userId } = (await request.json()) as { userId?: string }
    const target = userId ? userById(userId) : undefined
    if (!target || target.id === me.id) return error(404, 'NOT_FOUND')
    const existing = findChat(me.id, target.id)
    if (existing) return HttpResponse.json(toConversation(existing, me.id))
    if (restricted(target.id) || (target.settings.whoCanMessage === 'friends' && !areFriends(me.id, target.id))) {
      return error(403, 'MESSAGING_RESTRICTED')
    }
    return HttpResponse.json(toConversation(createChat(me.id, target.id), me.id), { status: 201 })
  }),

  http.get(`${BASE}/conversations/:id`, async ({ request, params }) => {
    await delay(200)
    const { fail, me, chat } = mine(request, String(params.id))
    return fail ?? HttpResponse.json(toConversation(chat, me.id))
  }),

  http.get(`${BASE}/conversations/:id/members`, async ({ request, params }) => {
    await delay(200)
    const { fail, chat } = mine(request, String(params.id))
    return (
      fail ??
      HttpResponse.json(
        chat.participants.map((p) => ({
          user: summary(userById(p.userId)!),
          role: 'member',
          joinedAt: chat.updatedAt,
          lastReadSeq: p.lastReadSeq,
          lastDeliveredSeq: p.lastDeliveredSeq,
        })),
      )
    )
  }),

  http.get(`${BASE}/conversations/:id/messages`, async ({ request, params }) => {
    await delay(400)
    const { fail, chat } = mine(request, String(params.id))
    if (fail) return fail
    const url = new URL(request.url)
    const before = Number(url.searchParams.get('beforeSeq') ?? Infinity)
    const limit = Number(url.searchParams.get('limit') ?? 30)
    const older = chat.messages.filter((m) => m.seq < before)
    return HttpResponse.json({ items: older.slice(-limit), hasMore: older.length > limit })
  }),
]
