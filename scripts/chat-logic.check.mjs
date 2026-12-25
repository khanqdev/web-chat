// Kiểm tra nhanh logic hàng chờ gửi và vá cache: node scripts/chat-logic.check.mjs (Node >= 22.18)
import assert from 'node:assert/strict'

import { applyMessage, applyReceipt, failMessage, nextToSend, receiptStatus, requeueSending, upsertMessage } from '../src/features/chat/logic.ts'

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

console.log('chat logic: ok')
