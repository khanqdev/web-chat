// Kiểm tra nhanh logic hàng chờ gửi và vá cache: node scripts/chat-logic.check.mjs (Node >= 22.18)
import assert from 'node:assert/strict'

import {
  applyMessage,
  applyReaction,
  applyRecall,
  applyReceipt,
  canRecall,
  splitFiles,
  messageType,
  failMessage,
  groupReceipt,
  nextToSend,
  receiptStatus,
  removeConversation,
  replaceConversation,
  requeueSending,
  upsertMessage,
} from '../src/features/chat/logic.ts'

const out = (clientMsgId, conversationId, status = 'queued') => ({ clientMsgId, conversationId, content: 'x', createdAt: '', status })
const ids = (list) => list.map((m) => m.clientMsgId)

const queue = [out('a', 'c1'), out('b', 'c1'), out('c', 'c2')]
assert.deepEqual(ids(nextToSend(queue)), ['a', 'c'])
const sending = queue.map((m) => (m.clientMsgId === 'a' ? { ...m, status: 'sending' } : m))
assert.deepEqual(ids(nextToSend(sending)), ['c'])
assert.deepEqual(ids(nextToSend(requeueSending(sending))), ['a', 'c'])
assert.deepEqual(failMessage(sending, 'a', { code: 'RATE_LIMITED' }).map((m) => m.status), ['failed', 'failed', 'failed'])
assert.deepEqual(failMessage(sending, 'a', { code: 'NOT_MEMBER' }).map((m) => m.status), ['failed', 'queued', 'queued'])

const msg = (seq, sender = 'peer') => ({ id: `m${seq}`, conversationId: 'c1', seq, sender: { id: sender }, content: 'hi', createdAt: '' })
const data = { pages: [{ items: [msg(1), msg(4)], hasMore: false }], pageParams: [null] }
assert.deepEqual(upsertMessage(data, msg(3)).pages[0].items.map((m) => m.seq), [1, 3, 4])
assert.equal(upsertMessage(data, msg(4)), data)

const conv = (id, lastSeq) => ({ id, lastSeq, me: { lastReadSeq: 1, unreadCount: lastSeq - 1 } })
const list = { pages: [{ items: [conv('c2', 1), conv('c1', 2)], nextCursor: null }], pageParams: [''] }
const next = applyMessage(list, msg(3), 'me').pages[0].items
assert.deepEqual([next[0].id, next[0].me.unreadCount], ['c1', 2])
assert.equal(applyMessage(list, msg(3, 'me'), 'me').pages[0].items[0].me.unreadCount, 0)
assert.equal(applyMessage(list, msg(2), 'me'), list)
assert.equal(applyMessage(list, { ...msg(3), conversationId: 'zz' }, 'me'), null)

const peer = { user: { id: 'peer' }, lastReadSeq: 2, lastDeliveredSeq: 2 }
const [read] = applyReceipt([peer], 'peer', 5, 'read')
assert.equal(receiptStatus(5, read), 'read')
assert.equal(applyReceipt([read], 'peer', 3, 'read')[0].lastReadSeq, 5)
assert.equal(receiptStatus(5, applyReceipt([peer], 'peer', 5, 'delivered')[0]), 'delivered')

const thread = {
  pages: [{ items: [{ ...msg(1), reactions: { like: 1 }, myReaction: 'like' }, { ...msg(2), replyTo: { id: 'm1', preview: 'hi' } }] }],
  pageParams: [null],
}
const [gone, reply] = applyRecall(thread, 'm1').pages[0].items
assert.deepEqual([gone.recalled, gone.content, gone.myReaction, reply.replyTo.preview], [true, null, null, null])
assert.equal(applyReaction(thread, 'm1', { like: 2 }).pages[0].items[0].myReaction, 'like')
assert.equal(applyReaction(thread, 'm1', {}, null).pages[0].items[0].myReaction, null)

const mine = { ...msg(3, 'me'), recalled: false, type: 'text', createdAt: '2026-01-01T00:00:00Z' }
const sentAt = Date.parse(mine.createdAt)
assert.equal(canRecall(mine, 'me', sentAt + 1000), true)
assert.equal(canRecall(mine, 'me', sentAt + 24 * 3600_000), false)
assert.equal(canRecall(mine, 'peer', sentAt), false)

const member = (id, lastReadSeq, joinedAt = '2025-01-01T00:00:00Z') => ({ user: { id }, lastReadSeq, lastDeliveredSeq: lastReadSeq, joinedAt })
const receipts = groupReceipt(mine, [member('me', 3), member('a', 3), member('b', 1), member('late', 3, '2026-02-01T00:00:00Z')], 'me')
assert.deepEqual(receipts.readers.map((m) => m.user.id), ['a'])

const order = (d) => d.pages[0].items.map((c) => c.id)
assert.deepEqual(order(replaceConversation(list, conv('c1', 2))), ['c2', 'c1'])
assert.deepEqual(order(replaceConversation(list, conv('c1', 3))), ['c1', 'c2'])
assert.deepEqual(order(removeConversation(list, 'c2')), ['c1'])

// conversation.updated đã gồm tin hệ thống: message.new theo sau không được đếm chưa đọc lần nữa
const updated = replaceConversation(list, conv('c1', 3))
assert.equal(applyMessage(updated, { ...msg(3), sender: null }, 'me'), updated)

const f = (name, type) => ({ name, type })
const picked = [...Array.from({ length: 21 }, (_, i) => f(`${i}.png`, 'image/png')), f('a.pdf', 'application/pdf'), f('x.svg', 'image/svg+xml')]
assert.deepEqual(splitFiles(picked).map((g) => [g.length, messageType(g)]), [[20, 'image'], [1, 'image'], [1, 'file'], [1, 'file']])
assert.equal(messageType(undefined), 'text')

console.log('chat logic: ok')
