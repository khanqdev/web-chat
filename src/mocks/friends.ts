import { delay, http, HttpResponse } from 'msw'

import type { Me } from '@/types/api'

import { emit } from './bus'
import { accept, addRequest, areFriends, friendsOf, pendingRequest, requests, SPECIAL, summary, unfriend, userById } from './db'
import { BASE, error, sessionUser } from './util'

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100

const unauthorized = () => error(401, 'UNAUTHORIZED')

/** limit và cursor theo contract B1; cursor = base64 của vị trí bắt đầu trang kế */
function paginate<T>(items: T[], url: URL) {
  const limit = Math.min(Number(url.searchParams.get('limit')) || DEFAULT_LIMIT, MAX_LIMIT)
  const cursor = url.searchParams.get('cursor')
  let start = 0
  if (cursor) {
    try {
      start = Number(atob(cursor))
    } catch {
      start = NaN
    }
    if (!Number.isInteger(start) || start < 0) return null
  }
  const end = start + limit
  return { items: items.slice(start, end), nextCursor: end < items.length ? btoa(String(end)) : null }
}

/** Yêu cầu đang chờ của đúng người nhận (accept/decline) hoặc người gửi (withdraw); sai thì 404 (B9) */
const findPending = (id: string, me: Me, role: 'to' | 'from') =>
  requests.find((r) => r.id === id && r.status === 'pending' && r[role].id === me.id)

export const friendHandlers = [
  http.get(`${BASE}/friends`, async ({ request }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return unauthorized()
    const page = paginate(friendsOf(me.id).map(summary), new URL(request.url))
    return page ? HttpResponse.json(page) : error(400, 'VALIDATION_FAILED', { fields: ['cursor'] })
  }),

  http.delete(`${BASE}/friends/:userId`, async ({ request, params }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return unauthorized()
    unfriend(me.id, String(params.userId))
    return new HttpResponse(null, { status: 204 })
  }),

  http.get(`${BASE}/friend-requests`, async ({ request }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return unauthorized()
    const url = new URL(request.url)
    const direction = url.searchParams.get('direction')
    if (direction !== 'incoming' && direction !== 'outgoing') return error(400, 'VALIDATION_FAILED', { fields: ['direction'] })

    const side = direction === 'incoming' ? 'to' : 'from'
    const list = requests.filter((r) => r.status === 'pending' && r[side].id === me.id)
    const page = paginate(list, url)
    return page ? HttpResponse.json(page) : error(400, 'VALIDATION_FAILED', { fields: ['cursor'] })
  }),

  http.post(`${BASE}/friend-requests`, async ({ request }) => {
    await delay(500)
    const me = sessionUser(request)
    if (!me) return unauthorized()

    const { toUserId } = (await request.json()) as { toUserId?: string }
    if (!toUserId || toUserId === me.id) return error(400, 'VALIDATION_FAILED', { fields: ['toUserId'] })
    const target = userById(toUserId)
    if (!target) return error(404, 'NOT_FOUND')
    if (areFriends(me.id, target.id)) return error(409, 'ALREADY_FRIENDS')
    if (pendingRequest(me.id, target.id)) return error(409, 'REQUEST_EXISTS')
    if (target.email === SPECIAL.limit) {
      return error(429, 'FRIEND_REQUEST_LIMIT', { retryAfterSec: 18000 }, { 'Retry-After': '18000' })
    }

    // Người kia đã gửi cho mình: tự chấp nhận (B4)
    const reverse = pendingRequest(target.id, me.id)
    if (reverse) {
      accept(reverse)
      emit('friend.accepted', { user: summary(me) })
      return HttpResponse.json(reverse, { status: 201 })
    }

    const created = addRequest(me, target)
    // Mô phỏng người nhận đồng ý sau 4 giây
    if (target.email === SPECIAL.sender) {
      setTimeout(() => {
        if (created.status !== 'pending') return
        accept(created)
        emit('friend.accepted', { user: summary(target) })
      }, 4000)
    }
    return HttpResponse.json(created, { status: 201 })
  }),

  http.post(`${BASE}/friend-requests/:id/accept`, async ({ request, params }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return unauthorized()
    const found = findPending(String(params.id), me, 'to')
    if (!found) return error(404, 'NOT_FOUND')
    accept(found)
    return HttpResponse.json(found)
  }),

  http.post(`${BASE}/friend-requests/:id/decline`, async ({ request, params }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return unauthorized()
    const found = findPending(String(params.id), me, 'to')
    if (!found) return error(404, 'NOT_FOUND')
    found.status = 'declined'
    return new HttpResponse(null, { status: 204 })
  }),

  http.delete(`${BASE}/friend-requests/:id`, async ({ request, params }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return unauthorized()
    const found = findPending(String(params.id), me, 'from')
    if (!found) return error(404, 'NOT_FOUND')
    found.status = 'cancelled'
    return new HttpResponse(null, { status: 204 })
  }),
]
