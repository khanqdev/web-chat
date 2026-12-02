import { HttpResponse } from 'msw'

import type { Me } from '@/types/api'

export const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export const error = (status: number, code: string, details?: Record<string, unknown>, headers?: HeadersInit) =>
  HttpResponse.json({ error: { code, message: code, details } }, { status, headers })

// access token giả -> người dùng, để handler biết ai đang gọi
const tokens = new Map<string, Me>()

export function registerToken(token: string, user: Me) {
  tokens.set(token, user)
}

/** Người dùng của Bearer token; null nếu thiếu hoặc không biết */
export function sessionUser(request: Request): Me | null {
  const token = request.headers.get('Authorization')?.replace(/^Bearer /, '')
  return (token && tokens.get(token)) || null
}
