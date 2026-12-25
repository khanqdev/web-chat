import { delay, http, HttpResponse } from 'msw'

import { plain } from '@/lib/utils'
import type { Attachment, Conversation, Me, Message, ReactionType, SystemEvent } from '@/types/api'

import { emit } from './bus'
import { demoUser } from './data'
import { areFriends, friendsOf, summary, userByEmail, userById } from './db'
import { takeUpload } from './uploads'
import { BASE, error, sessionUser } from './util'

// Dữ liệu chat của MSW: trong bộ nhớ, tải lại trang là mất.
// Cách thử: mai@webchat.test -> MESSAGING_RESTRICTED; tin "/fail" không có ack; quá 20 tin/10 giây -> RATE_LIMITED

type Participant = { userId: string; lastReadSeq: number; lastDeliveredSeq: number; joinedSeq: number; joinedAt: string }
type Stored = Omit<Message, 'replyTo' | 'reactions' | 'myReaction'> & {
  replyToId: string | null
  reactions: Record<string, ReactionType>
}
type Chat = {
  id: string
  type: 'direct' | 'group'
  name: string | null
  ownerId: string | null
  participants: Participant[]
  messages: Stored[]
  updatedAt: string
  avatarUrl?: string
  dissolved?: boolean
}

const chats: Chat[] = []
const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 24)
const user = (id: string) => summary(userById(id)!)

const isMember = (chat: Chat, userId: string) => chat.participants.some((p) => p.userId === userId)
const participant = (chat: Chat, userId: string) => chat.participants.find((p) => p.userId === userId)!
const findDirect = (a: string, b: string) => chats.find((c) => c.type === 'direct' && isMember(c, a) && isMember(c, b))
const peerId = (chat: Chat, myId: string) => chat.participants.find((p) => p.userId !== myId)!.userId
const lastSeq = (chat: Chat) => chat.messages.at(-1)?.seq ?? 0

const previewText = (m: Stored) => m.content?.slice(0, 100) || m.attachments[0]?.name || null

/** Tin như người xem thấy: phần trích dẫn và reaction tính theo từng người */
function view(chat: Chat, stored: Stored, viewerId: string): Message {
  const { replyToId, reactions, ...message } = stored
  const original = chat.messages.find((m) => m.id === replyToId)
  const hidden = original && (original.recalled || original.seq <= participant(chat, viewerId).joinedSeq)
  const counts: Message['reactions'] = {}
  for (const type of Object.values(reactions)) counts[type] = (counts[type] ?? 0) + 1
  return {
    ...message,
    replyTo: original
      ? {
          id: original.id,
          seq: original.seq,
          type: original.type,
          sender: original.sender,
          preview: hidden ? null : previewText(original),
        }
      : null,
    reactions: counts,
    myReaction: reactions[viewerId] ?? null,
  }
}

function toConversation(chat: Chat, myId: string): Conversation {
  const last = chat.messages.at(-1)
  const { lastReadSeq } = participant(chat, myId)
  const group = chat.type === 'group'
  return {
    id: chat.id,
    type: chat.type,
    name: group ? chat.name || chat.participants.slice(0, 3).map((p) => user(p.userId).displayName).join(', ') : null,
    avatarUrl: chat.avatarUrl ?? null,
    peer: group ? null : user(peerId(chat, myId)),
    ownerId: chat.ownerId,
    memberCount: chat.participants.length,
    lastMessage: last
      ? {
          id: last.id,
          seq: last.seq,
          sender: last.sender,
          type: last.type,
          recalled: last.recalled,
          createdAt: last.createdAt,
          text: previewText(last),
        }
      : null,
    lastSeq: lastSeq(chat),
    me: {
      role: group ? (chat.ownerId === myId ? 'owner' : 'member') : null,
      lastReadSeq,
      unreadCount: lastSeq(chat) - lastReadSeq,
      mutedUntil: null,
    },
    status: chat.dissolved ? 'dissolved' : 'active',
    updatedAt: chat.updatedAt,
  }
}

function push(chat: Chat, fields: Partial<Stored>, at = Date.now()): Stored {
  const message: Stored = {
    id: newId(),
    conversationId: chat.id,
    seq: lastSeq(chat) + 1,
    clientMsgId: null,
    sender: null,
    type: 'text',
    content: null,
    attachments: [],
    system: null,
    recalled: false,
    replyToId: null,
    reactions: {},
    createdAt: new Date(at).toISOString(),
    ...fields,
  }
  chat.messages.push(message)
  chat.updatedAt = message.createdAt
  return message
}

function append(chat: Chat, sender: Me, content: string, clientMsgId: string | null, at = Date.now(), replyToId: string | null = null) {
  const message = push(chat, { sender: summary(sender), content, clientMsgId, replyToId }, at)
  const mine = participant(chat, sender.id)
  mine.lastReadSeq = mine.lastDeliveredSeq = message.seq
  return message
}

function systemMessage(chat: Chat, event: SystemEvent['event'], actorId: string, targetIds: string[], at = Date.now(), data: Record<string, string> = {}) {
  return push(chat, { type: 'system', system: { event, actor: user(actorId), targets: targetIds.map(user), data } }, at)
}

const newParticipant = (userId: string, joinedSeq = 0, at = Date.now()): Participant => ({
  userId,
  lastReadSeq: joinedSeq,
  lastDeliveredSeq: joinedSeq,
  joinedSeq,
  joinedAt: new Date(at).toISOString(),
})

function createChat(userIds: string[], group?: { name: string | null; ownerId: string }, at = Date.now()): Chat {
  const chat: Chat = {
    id: newId(),
    type: group ? 'group' : 'direct',
    name: group?.name ?? null,
    ownerId: group?.ownerId ?? null,
    participants: userIds.map((id) => newParticipant(id, 0, at)),
    messages: [],
    updatedAt: new Date(at).toISOString(),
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

/** Người khác gửi tin tới người dùng đang đăng nhập */
function receive(chat: Chat, me: Me, content: string) {
  if (!isMember(chat, me.id)) return
  emit('message.new', view(chat, append(chat, userById(peerId(chat, me.id))!, content, null), me.id))
}

export function incomingMessage(me: Me, content = 'Tin nhắn thử từ người kia') {
  const chat = chats.find((c) => isMember(c, me.id))
  if (chat) receive(chat, me, content)
}

/** Giả lập trưởng nhóm xoá mình khỏi một nhóm không phải của mình */
export function removeMe(me: Me) {
  const chat = chats.find((c) => c.type === 'group' && c.ownerId !== me.id && isMember(c, me.id))
  if (!chat) return
  chat.participants = chat.participants.filter((p) => p.userId !== me.id)
  emit('conversation.removed', { conversationId: chat.id, reason: 'removed' })
}

const restricted = (userId: string) => userById(userId)?.email === 'mai@webchat.test'
const sentAt: number[] = []
let blockedUntil = 0

/** /app/messages.send của mock: trả ack rồi giả lập người kia nhận, xem và trả lời */
export function mockSend(
  me: Me,
  body: {
    clientMsgId: string
    conversationId: string
    type?: 'text' | 'image' | 'file'
    content: string | null
    attachmentFileIds?: string[]
    replyToId?: string | null
  },
  ack: (data: unknown) => void,
) {
  const { clientMsgId, conversationId, type = 'text', attachmentFileIds = [], replyToId = null } = body
  const content = body.content?.trim() ?? ''
  if (content === '/fail') return
  const fail = (code: string, details?: Record<string, unknown>) => ack({ clientMsgId, ok: false, error: { code, details } })

  const chat = chats.find((c) => c.id === conversationId)
  if (!chat) return fail('NOT_FOUND')
  if (!isMember(chat, me.id)) return fail('NOT_MEMBER')
  const existing = chat.messages.find((m) => m.clientMsgId === clientMsgId)
  if (existing) return ack({ clientMsgId, ok: true, message: view(chat, existing, me.id) })
  if (chat.dissolved) return fail('CONVERSATION_DISSOLVED')
  if (chat.type === 'direct' && restricted(peerId(chat, me.id))) return fail('MESSAGING_RESTRICTED')
  if ((type === 'text' && !content) || content.length > 5000) return fail('VALIDATION_FAILED')
  const count = attachmentFileIds.length
  if (type === 'text' ? count > 0 : count < 1 || count > (type === 'image' ? 20 : 1)) return fail('VALIDATION_FAILED')
  if (replyToId) {
    const original = chat.messages.find((m) => m.id === replyToId)
    if (!original || original.recalled || original.type === 'system' || original.seq <= participant(chat, me.id).joinedSeq) {
      return fail('VALIDATION_FAILED', { fields: ['replyToId'] })
    }
  }

  const now = Date.now()
  while (sentAt.length && now - sentAt[0] > 10_000) sentAt.shift()
  if (blockedUntil <= now && sentAt.length >= 20) blockedUntil = now + 30_000
  if (blockedUntil > now) return fail('RATE_LIMITED', { retryAfterSec: Math.ceil((blockedUntil - now) / 1000) })
  sentAt.push(now)

  const first = chat.messages.length === 0
  const attachments = attachmentFileIds.map((id) => takeUpload(id, me.id, 'attachment'))
  if (attachments.some((a) => !a)) return fail('VALIDATION_FAILED', { fields: ['attachmentFileIds'] })
  const stored = append(chat, me, content, clientMsgId, now, replyToId)
  Object.assign(stored, { type, content: content || null, attachments: attachments as Attachment[] })
  const message = view(chat, stored, me.id)
  ack({ clientMsgId, ok: true, message })
  if (first) emit('conversation.created', toConversation(chat, me.id))
  emit('message.new', message)
  for (const { userId } of chat.participants.filter((p) => p.userId !== me.id)) {
    setTimeout(() => advance(userId, chat.id, message.seq, 'delivered'), 1000)
    setTimeout(() => advance(userId, chat.id, message.seq, 'read'), 2500)
  }
  setTimeout(() => receive(chat, me, `Mình nhận được rồi: "${(content || previewText(stored) || '').slice(0, 40)}"`), 4000)
}

function seed() {
  const [an, bao, chau, dung] = friendsOf(demoUser.id)
  const min = 60_000
  const talk = (friend: Me, lines: [boolean, string][], endedAgo: number) => {
    const chat = createChat([demoUser.id, friend.id])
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

  // Hai nhóm: một của mình (thử thêm/xoá thành viên), một của người khác (mockRealtime.removeMe)
  const group = (name: string, owner: Me, members: Me[], endedAgo: number) => {
    const at = Date.now() - endedAgo - 10 * min
    const chat = createChat([owner, ...members].map((u) => u.id), { name, ownerId: owner.id }, at)
    systemMessage(chat, 'group.created', owner.id, members.map((u) => u.id), at)
    return chat
  }
  const mineGroup = group('Nhóm Dự án Web Chat', demoUser, [an, bao, chau], min)
  const first = append(mineGroup, an, 'Mình đẩy bản wireframe lên rồi nhé, mọi người xem giúp.', null, Date.now() - 5 * min)
  first.reactions = { [bao.id]: 'love', [chau.id]: 'love' }
  append(mineGroup, demoUser, 'Ổn rồi, mình góp ý thêm phần thanh nhập tin.', newId(), Date.now() - 3 * min, first.id)
  const recalled = append(mineGroup, bao, '', null, Date.now() - 2 * min)
  Object.assign(recalled, { recalled: true, content: null })
  for (const p of mineGroup.participants) p.lastReadSeq = p.lastDeliveredSeq = lastSeq(mineGroup)

  const theirs = group('Cà phê cuối tuần', dung, [demoUser, an], 2 * 24 * 60 * min)
  append(theirs, dung, 'Thứ bảy nhé mọi người', null, Date.now() - 2 * 24 * 60 * min)
  participant(theirs, demoUser.id).lastReadSeq = lastSeq(theirs)
}
seed()

/** Hội thoại của người đang gọi, hoặc mã lỗi theo thiết kế S5 */
function mine(request: Request, id: string) {
  const me = sessionUser(request)
  if (!me) return { fail: error(401, 'UNAUTHORIZED') }
  const chat = chats.find((c) => c.id === id)
  if (!chat) return { fail: error(404, 'NOT_FOUND') }
  if (!isMember(chat, me.id)) return { fail: error(403, 'NOT_MEMBER') }
  return { me, chat }
}

/** Tin người gọi được thấy, hoặc mã lỗi theo thiết kế S6 */
function myMessage(request: Request, messageId: string) {
  const me = sessionUser(request)
  if (!me) return { fail: error(401, 'UNAUTHORIZED') }
  const chat = chats.find((c) => c.messages.some((m) => m.id === messageId))
  if (!chat) return { fail: error(404, 'NOT_FOUND') }
  if (!isMember(chat, me.id)) return { fail: error(403, 'NOT_MEMBER') }
  const message = chat.messages.find((m) => m.id === messageId)!
  if (message.seq <= participant(chat, me.id).joinedSeq) return { fail: error(404, 'NOT_FOUND') }
  return { me, chat, message }
}

async function react(request: Request, messageId: string, type: ReactionType | null) {
  await delay(200)
  const { fail, me, chat, message } = myMessage(request, messageId)
  if (fail) return fail
  if (chat.dissolved) return error(422, 'CONVERSATION_DISSOLVED')
  if (message.recalled || message.type === 'system') return error(400, 'VALIDATION_FAILED')
  if (chat.type === 'direct' && restricted(peerId(chat, me.id))) return error(403, 'MESSAGING_RESTRICTED')
  if (type) message.reactions[me.id] = type
  else delete message.reactions[me.id]
  const result = view(chat, message, me.id)
  emit('reaction.updated', { conversationId: chat.id, messageId, reactions: result.reactions, userId: me.id, type })
  return HttpResponse.json(result)
}

export const chatHandlers = [
  http.get(`${BASE}/search`, async ({ request }) => {
    await delay(150)
    const me = sessionUser(request)
    if (!me) return error(401, 'UNAUTHORIZED')
    const url = new URL(request.url)
    const q = url.searchParams.get('q')?.trim() ?? ''
    if (!q || q.length > 50) return error(400, 'VALIDATION_FAILED', { fields: ['q'] })
    const limit = Number(url.searchParams.get('limit') ?? 10)
    const matches = (name: string | null) => plain(name ?? '').includes(plain(q))
    return HttpResponse.json({
      friends: friendsOf(me.id).filter((u) => matches(u.displayName)).slice(0, limit).map(summary),
      groups: chats
        .filter((c) => c.type === 'group' && isMember(c, me.id))
        .map((c) => toConversation(c, me.id))
        .filter((c) => matches(c.name))
        .slice(0, limit),
    })
  }),

  http.get(`${BASE}/conversations`, async ({ request }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return error(401, 'UNAUTHORIZED')
    const url = new URL(request.url)
    const start = Number(url.searchParams.get('cursor') ?? 0)
    const limit = Number(url.searchParams.get('limit') ?? 20)
    const list = chats
      .filter((c) => c.messages.length && isMember(c, me.id))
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
    const existing = findDirect(me.id, target.id)
    if (existing) return HttpResponse.json(toConversation(existing, me.id))
    if (restricted(target.id) || (target.settings.whoCanMessage === 'friends' && !areFriends(me.id, target.id))) {
      return error(403, 'MESSAGING_RESTRICTED')
    }
    return HttpResponse.json(toConversation(createChat([me.id, target.id]), me.id), { status: 201 })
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
          user: user(p.userId),
          role: p.userId === chat.ownerId ? 'owner' : 'member',
          joinedAt: p.joinedAt,
          lastReadSeq: p.lastReadSeq,
          lastDeliveredSeq: p.lastDeliveredSeq,
        })),
      )
    )
  }),

  http.get(`${BASE}/conversations/:id/messages`, async ({ request, params }) => {
    await delay(400)
    const { fail, me, chat } = mine(request, String(params.id))
    if (fail) return fail
    const url = new URL(request.url)
    const before = Number(url.searchParams.get('beforeSeq') ?? Infinity)
    const limit = Number(url.searchParams.get('limit') ?? 30)
    const { joinedSeq } = participant(chat, me.id)
    const older = chat.messages.filter((m) => m.seq < before && m.seq > joinedSeq)
    return HttpResponse.json({ items: older.slice(-limit).map((m) => view(chat, m, me.id)), hasMore: older.length > limit })
  }),

  http.post(`${BASE}/conversations/group`, async ({ request }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return error(401, 'UNAUTHORIZED')
    const body = (await request.json()) as { name?: string; memberIds?: string[] }
    const ids = [...new Set(body.memberIds ?? [])].filter((id) => id !== me.id)
    const name = body.name?.trim() || null
    if (name && name.length > 100) return error(400, 'VALIDATION_FAILED', { fields: ['name'] })
    if (ids.length < 2) return error(422, 'GROUP_TOO_SMALL')
    if (ids.length > 99) return error(422, 'GROUP_FULL')
    if (!ids.every((id) => areFriends(me.id, id))) return error(422, 'NOT_FRIENDS')

    const chat = createChat([me.id, ...ids], { name, ownerId: me.id })
    const message = systemMessage(chat, 'group.created', me.id, ids)
    participant(chat, me.id).lastReadSeq = message.seq
    emit('conversation.created', toConversation(chat, me.id))
    emit('message.new', view(chat, message, me.id))
    return HttpResponse.json(toConversation(chat, me.id), { status: 201 })
  }),

  http.post(`${BASE}/conversations/:id/members`, async ({ request, params }) => {
    await delay(300)
    const { fail, me, chat } = mine(request, String(params.id))
    if (fail) return fail
    if (chat.type !== 'group') return error(400, 'VALIDATION_FAILED')
    if (chat.dissolved) return error(422, 'CONVERSATION_DISSOLVED')
    if (chat.ownerId !== me.id) return error(403, 'FORBIDDEN')
    const { userIds = [] } = (await request.json()) as { userIds?: string[] }
    const added = [...new Set(userIds)].filter((id) => !isMember(chat, id))
    if (!added.every((id) => areFriends(me.id, id))) return error(422, 'NOT_FRIENDS')
    if (chat.participants.length + added.length > 100) return error(422, 'GROUP_FULL')
    if (added.length) {
      chat.participants.push(...added.map((id) => newParticipant(id, lastSeq(chat))))
      const message = systemMessage(chat, 'member.added', me.id, added)
      participant(chat, me.id).lastReadSeq = message.seq
      emit('conversation.updated', toConversation(chat, me.id))
      emit('message.new', view(chat, message, me.id))
    }
    return HttpResponse.json(toConversation(chat, me.id))
  }),

  http.delete(`${BASE}/conversations/:id/members/:userId`, async ({ request, params }) => {
    await delay(300)
    const { fail, me, chat } = mine(request, String(params.id))
    if (fail) return fail
    if (chat.type !== 'group') return error(400, 'VALIDATION_FAILED')
    if (chat.dissolved) return error(422, 'CONVERSATION_DISSOLVED')
    if (chat.ownerId !== me.id) return error(403, 'FORBIDDEN')
    const userId = String(params.userId)
    if (userId === me.id) return error(400, 'VALIDATION_FAILED', { fields: ['userId'] })
    if (isMember(chat, userId)) {
      chat.participants = chat.participants.filter((p) => p.userId !== userId)
      const message = systemMessage(chat, 'member.removed', me.id, [userId])
      participant(chat, me.id).lastReadSeq = message.seq
      emit('conversation.updated', toConversation(chat, me.id))
      emit('message.new', view(chat, message, me.id))
    }
    return new HttpResponse(null, { status: 204 })
  }),

  http.post(`${BASE}/conversations/:id/leave`, async ({ request, params }) => {
    await delay(300)
    const { fail, me, chat } = mine(request, String(params.id))
    if (fail) return fail
    if (chat.type !== 'group') return error(400, 'VALIDATION_FAILED')
    if (chat.dissolved) return error(422, 'CONVERSATION_DISSOLVED')
    const { newOwnerId } = (await request.json()) as { newOwnerId?: string }
    const owner = chat.ownerId === me.id
    if (owner) {
      if (!newOwnerId) return error(422, 'OWNER_MUST_TRANSFER')
      if (newOwnerId === me.id || !isMember(chat, newOwnerId)) return error(400, 'VALIDATION_FAILED', { fields: ['newOwnerId'] })
      chat.ownerId = newOwnerId
      systemMessage(chat, 'owner.transferred', me.id, [newOwnerId])
    }
    systemMessage(chat, 'member.left', me.id, [])
    chat.participants = chat.participants.filter((p) => p.userId !== me.id)
    emit('conversation.removed', { conversationId: chat.id, reason: 'left' })
    return new HttpResponse(null, { status: 204 })
  }),

  http.delete(`${BASE}/conversations/:id`, async ({ request, params }) => {
    await delay(300)
    const { fail, me, chat } = mine(request, String(params.id))
    if (fail) return fail
    if (chat.type !== 'group') return error(400, 'VALIDATION_FAILED')
    if (chat.dissolved) return error(422, 'CONVERSATION_DISSOLVED')
    if (chat.ownerId !== me.id) return error(403, 'FORBIDDEN')
    chat.dissolved = true
    const message = systemMessage(chat, 'group.dissolved', me.id, [])
    participant(chat, me.id).lastReadSeq = message.seq
    emit('conversation.updated', toConversation(chat, me.id))
    emit('message.new', view(chat, message, me.id))
    return new HttpResponse(null, { status: 204 })
  }),

  http.patch(`${BASE}/conversations/:id`, async ({ request, params }) => {
    await delay(300)
    const { fail, me, chat } = mine(request, String(params.id))
    if (fail) return fail
    if (chat.type !== 'group') return error(400, 'VALIDATION_FAILED')
    if (chat.dissolved) return error(422, 'CONVERSATION_DISSOLVED')
    if (chat.ownerId !== me.id) return error(403, 'FORBIDDEN')
    const body = (await request.json()) as { name?: string; avatarFileId?: string }
    const messages: Stored[] = []
    if (body.name !== undefined) {
      const name = body.name.trim()
      if (name.length > 100) return error(400, 'VALIDATION_FAILED', { fields: ['name'] })
      chat.name = name || null
      messages.push(systemMessage(chat, 'group.renamed', me.id, [], Date.now(), { newName: name }))
    }
    if (body.avatarFileId) {
      const file = takeUpload(body.avatarFileId, me.id, 'group_avatar')
      if (!file) return error(400, 'VALIDATION_FAILED', { fields: ['avatarFileId'] })
      chat.avatarUrl = file.url
      messages.push(systemMessage(chat, 'group.avatarChanged', me.id, []))
    }
    if (messages.length) participant(chat, me.id).lastReadSeq = lastSeq(chat)
    emit('conversation.updated', toConversation(chat, me.id))
    for (const message of messages) emit('message.new', view(chat, message, me.id))
    return HttpResponse.json(toConversation(chat, me.id))
  }),

  http.post(`${BASE}/messages/:id/recall`, async ({ request, params }) => {
    await delay(300)
    const { fail, me, chat, message } = myMessage(request, String(params.id))
    if (fail) return fail
    if (chat.dissolved) return error(422, 'CONVERSATION_DISSOLVED')
    if (message.sender?.id !== me.id) return error(403, 'NOT_SENDER')
    if (!message.recalled) {
      if (Date.now() - Date.parse(message.createdAt) >= 24 * 3600_000) return error(422, 'RECALL_WINDOW_EXPIRED')
      Object.assign(message, { recalled: true, content: null, attachments: [], reactions: {}, replyToId: null })
      emit('message.recalled', { conversationId: chat.id, messageId: message.id, seq: message.seq })
    }
    return HttpResponse.json(view(chat, message, me.id))
  }),

  http.put(`${BASE}/messages/:id/reaction`, async ({ request, params }) => {
    const { type } = (await request.clone().json()) as { type: ReactionType }
    return react(request, String(params.id), type)
  }),

  http.delete(`${BASE}/messages/:id/reaction`, ({ request, params }) => react(request, String(params.id), null)),
]
