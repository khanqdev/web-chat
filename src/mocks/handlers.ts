import { delay, http, HttpResponse } from 'msw'

import { decodeIdToken } from '@/lib/google-identity'
import type { AuthResponse, Me, RegisterRequest, RegisterResponse } from '@/types/api'

import { chatHandlers } from './chat'
import { DEMO_ACCOUNT, demoUser, makeUser, MOCK_OTP } from './data'
import { friendHandlers } from './friends'
import { pushHandlers } from './push'
import { uploadHandlers } from './uploads'
import { userHandlers } from './users'
import { BASE, error, registerToken } from './util'

const SEC = 1000
const MIN = 60 * SEC

// Quy tắc theo docs/plan/05-api-contract.md mục 2.1
const LOGIN_MAX_FAILED = 5
const LOCK_MS = 15 * MIN
const OTP_TTL_MS = 5 * MIN
const OTP_MAX_FAILED = 5
const RESEND_GAP_MS = 60 * SEC
const RESEND_MAX_PER_HOUR = 5

type Account = { password: string; user: Me }
type PendingSignup = {
  request: RegisterRequest
  otpExpiresAt: number
  failed: number
  lockedUntil: number
  sentAt: number[]
}

// Trạng thái nằm trong bộ nhớ của service worker client: tải lại trang là mất
const accounts = new Map<string, Account>([[DEMO_ACCOUNT.email, { password: DEMO_ACCOUNT.password, user: demoUser }]])
const pendingSignups = new Map<string, PendingSignup>()
const passwordResets = new Map<string, Omit<PendingSignup, 'request'>>()
let loginFailed = 0
let loginLockedUntil = 0

const authResponse = (user: Me): AuthResponse => {
  const accessToken = `mock.${crypto.randomUUID()}`
  registerToken(accessToken, user)
  return { accessToken, accessTokenExpiresIn: 900, user }
}

function sendOtp(email: string, signup: PendingSignup): RegisterResponse {
  const now = Date.now()
  signup.otpExpiresAt = now + OTP_TTL_MS
  signup.failed = 0
  signup.sentAt = [...signup.sentAt.filter((t) => now - t < 60 * MIN), now]
  console.info(`[MSW] OTP cho ${email}: ${MOCK_OTP}`)
  return {
    email,
    otpExpiresAt: new Date(signup.otpExpiresAt).toISOString(),
    resendAvailableAt: new Date(now + RESEND_GAP_MS).toISOString(),
  }
}

export const handlers = [
  http.post(`${BASE}/auth/login`, async ({ request }) => {
    await delay(600)
    const now = Date.now()
    if (loginLockedUntil > now) {
      return error(423, 'AUTH_LOCKED', { retryAfterSec: Math.ceil((loginLockedUntil - now) / SEC) })
    }

    const { email, password } = (await request.json()) as { email: string; password: string }
    const account = accounts.get(email.trim().toLowerCase())
    if (!account || account.password !== password) {
      loginFailed += 1
      if (loginFailed >= LOGIN_MAX_FAILED) {
        loginFailed = 0
        loginLockedUntil = now + LOCK_MS
        return error(423, 'AUTH_LOCKED', { retryAfterSec: LOCK_MS / SEC })
      }
      return error(401, 'AUTH_INVALID_CREDENTIALS')
    }

    loginFailed = 0
    return HttpResponse.json(authResponse(account.user))
  }),

  http.post(`${BASE}/auth/register`, async ({ request }) => {
    await delay(700)
    const body = (await request.json()) as RegisterRequest
    const email = body.email.trim().toLowerCase()
    const displayName = body.displayName.trim()

    const fields = [
      ...(displayName.length < 2 || displayName.length > 50 ? ['displayName'] : []),
      ...(body.password.length < 8 ? ['password'] : []),
    ]
    if (fields.length) return error(400, 'VALIDATION_FAILED', { fields })
    if (accounts.has(email)) return error(409, 'EMAIL_TAKEN')

    const signup: PendingSignup = pendingSignups.get(email) ?? {
      request: body,
      otpExpiresAt: 0,
      failed: 0,
      lockedUntil: 0,
      sentAt: [],
    }
    signup.request = { ...body, email, displayName }
    pendingSignups.set(email, signup)
    return HttpResponse.json(sendOtp(email, signup), { status: 202 })
  }),

  http.post(`${BASE}/auth/register/resend-otp`, async ({ request }) => {
    await delay(500)
    const { email: raw } = (await request.json()) as { email: string }
    const email = raw.trim().toLowerCase()
    const signup = pendingSignups.get(email)
    if (!signup) return error(404, 'NOT_FOUND')

    const now = Date.now()
    const recent = signup.sentAt.filter((t) => now - t < 60 * MIN)
    const last = recent.at(-1) ?? 0
    if (now - last < RESEND_GAP_MS) {
      return error(429, 'RATE_LIMITED', { retryAfterSec: Math.ceil((RESEND_GAP_MS - (now - last)) / SEC) })
    }
    if (recent.length >= RESEND_MAX_PER_HOUR) {
      return error(429, 'RATE_LIMITED', { retryAfterSec: Math.ceil((recent[0] + 60 * MIN - now) / SEC) })
    }
    return HttpResponse.json(sendOtp(email, signup), { status: 202 })
  }),

  http.post(`${BASE}/auth/register/verify`, async ({ request }) => {
    await delay(600)
    const { email: raw, otp } = (await request.json()) as { email: string; otp: string }
    const email = raw.trim().toLowerCase()
    const signup = pendingSignups.get(email)
    if (!signup) return error(410, 'OTP_EXPIRED')

    const now = Date.now()
    if (signup.lockedUntil > now) return error(423, 'OTP_LOCKED')
    if (signup.otpExpiresAt <= now) return error(410, 'OTP_EXPIRED')

    if (otp !== MOCK_OTP) {
      signup.failed += 1
      if (signup.failed >= OTP_MAX_FAILED) {
        signup.lockedUntil = now + LOCK_MS
        return error(423, 'OTP_LOCKED')
      }
      return error(400, 'OTP_INVALID', { attemptsLeft: OTP_MAX_FAILED - signup.failed })
    }

    const { request: req } = signup
    const user = makeUser(crypto.randomUUID().replaceAll('-', '').slice(0, 24), email, req.displayName, req.language)
    accounts.set(email, { password: req.password, user })
    pendingSignups.delete(email)
    return HttpResponse.json({ ...authResponse(user), isNewUser: true }, { status: 201 })
  }),

  // Luôn 202 kể cả email không tồn tại (tránh dò email); chỉ tài khoản có thật mới nhận mã
  http.post(`${BASE}/auth/password/forgot`, async ({ request }) => {
    await delay(600)
    const { email: raw } = (await request.json()) as { email: string }
    const email = raw.trim().toLowerCase()
    const now = Date.now()

    const entry = passwordResets.get(email) ?? { otpExpiresAt: 0, failed: 0, lockedUntil: 0, sentAt: [] }
    const recent = entry.sentAt.filter((t) => now - t < 60 * MIN)
    const last = recent.at(-1) ?? 0
    if (now - last < RESEND_GAP_MS) {
      return error(429, 'RATE_LIMITED', { retryAfterSec: Math.ceil((RESEND_GAP_MS - (now - last)) / SEC) })
    }
    if (recent.length >= RESEND_MAX_PER_HOUR) {
      return error(429, 'RATE_LIMITED', { retryAfterSec: Math.ceil((recent[0] + 60 * MIN - now) / SEC) })
    }

    entry.sentAt = [...recent, now]
    entry.otpExpiresAt = now + OTP_TTL_MS
    entry.failed = 0
    passwordResets.set(email, entry)
    if (accounts.has(email)) console.info(`[MSW] OTP đặt lại mật khẩu cho ${email}: ${MOCK_OTP}`)
    return new HttpResponse(null, { status: 202 })
  }),

  http.post(`${BASE}/auth/password/reset`, async ({ request }) => {
    await delay(600)
    const { email: raw, otp, newPassword } = (await request.json()) as {
      email: string
      otp: string
      newPassword: string
    }
    const email = raw.trim().toLowerCase()
    const entry = passwordResets.get(email)
    const account = accounts.get(email)
    const now = Date.now()

    if (!newPassword || newPassword.length < 8) return error(400, 'VALIDATION_FAILED', { fields: ['newPassword'] })
    if (!entry || entry.otpExpiresAt <= now) return error(410, 'OTP_EXPIRED')
    if (entry.lockedUntil > now) return error(423, 'OTP_LOCKED')

    // Email không có tài khoản: xử lý như mã sai để không lộ email nào tồn tại
    if (!account || otp !== MOCK_OTP) {
      entry.failed += 1
      if (entry.failed >= OTP_MAX_FAILED) {
        entry.lockedUntil = now + LOCK_MS
        return error(423, 'OTP_LOCKED')
      }
      return error(400, 'OTP_INVALID', { attemptsLeft: OTP_MAX_FAILED - entry.failed })
    }

    // OTP dùng một lần; tài khoản chỉ có Google cũng có thêm đăng nhập mật khẩu
    account.password = newPassword
    if (!account.user.authProviders.includes('password')) account.user.authProviders.push('password')
    passwordResets.delete(email)
    loginFailed = 0
    loginLockedUntil = 0
    return new HttpResponse(null, { status: 204 })
  }),

  // Mock chỉ đọc payload của ID token Google, KHÔNG xác minh chữ ký (backend thật phải xác minh)
  http.post(`${BASE}/auth/google`, async ({ request }) => {
    await delay(500)
    const { idToken } = (await request.json()) as { idToken?: string }
    const claims = idToken ? decodeIdToken(idToken) : {}
    const email = claims.email?.toLowerCase()
    if (!email) return error(401, 'GOOGLE_TOKEN_INVALID')

    const existing = accounts.get(email)
    if (existing) {
      // Email trùng tài khoản mật khẩu chưa liên kết Google
      if (!existing.user.authProviders.includes('google')) return error(409, 'ACCOUNT_LINK_REQUIRED')
      return HttpResponse.json(authResponse(existing.user))
    }

    const user: Me = {
      ...makeUser(crypto.randomUUID().replaceAll('-', '').slice(0, 24), email, claims.name ?? email.split('@')[0]),
      avatarUrl: claims.picture ?? null,
      authProviders: ['google'],
    }
    accounts.set(email, { password: '', user })
    return HttpResponse.json({ ...authResponse(user), isNewUser: true })
  }),

  // Mock không giữ cookie refresh: tải lại trang sẽ quay về /login
  http.post(`${BASE}/auth/refresh`, () => error(401, 'TOKEN_EXPIRED')),

  http.post(`${BASE}/auth/logout`, () => new HttpResponse(null, { status: 204 })),

  ...userHandlers,
  ...friendHandlers,
  ...chatHandlers,
  ...uploadHandlers,
  ...pushHandlers,
]
