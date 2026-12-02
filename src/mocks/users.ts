import { delay, http, HttpResponse } from 'msw'

import type { UpdateMeRequest } from '@/types/api'

import { relation, summary, userByEmail } from './db'
import { BASE, error, sessionUser } from './util'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const userHandlers = [
  http.get(`${BASE}/users/me`, ({ request }) => {
    const me = sessionUser(request)
    return me ? HttpResponse.json(me) : error(401, 'UNAUTHORIZED')
  }),

  // Contract mục 2.2: body partial, server trim; bio rỗng lưu null
  http.patch(`${BASE}/users/me`, async ({ request }) => {
    await delay(500)
    const me = sessionUser(request)
    if (!me) return error(401, 'UNAUTHORIZED')

    const body = (await request.json()) as UpdateMeRequest
    const displayName = body.displayName?.trim()
    const bio = body.bio === undefined ? undefined : (body.bio?.trim() ?? '')
    const fields = [
      ...(displayName !== undefined && (displayName.length < 2 || displayName.length > 50) ? ['displayName'] : []),
      ...(bio !== undefined && bio.length > 160 ? ['bio'] : []),
    ]
    if (fields.length) return error(400, 'VALIDATION_FAILED', { fields })

    if (displayName !== undefined) me.displayName = displayName
    if (bio !== undefined) me.bio = bio || null
    return HttpResponse.json(me)
  }),

  // hidden@ và email lạ cùng trả 404 giống hệt nhau
  http.get(`${BASE}/users/search`, async ({ request }) => {
    await delay(400)
    const me = sessionUser(request)
    if (!me) return error(401, 'UNAUTHORIZED')

    const email = new URL(request.url).searchParams.get('email')?.trim().toLowerCase() ?? ''
    if (!EMAIL_RE.test(email)) return error(400, 'VALIDATION_FAILED', { fields: ['email'] })

    const found = email === me.email ? me : userByEmail(email)
    if (!found || email === 'hidden@webchat.test') return error(404, 'NOT_FOUND')
    return HttpResponse.json({ user: summary(found), ...relation(me.id, found.id) })
  }),
]
