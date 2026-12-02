import type { FriendRequest, Me, RelationStatus, UserSummary } from '@/types/api'

import { demoUser, makeUser } from './data'

// Dữ liệu bạn bè của MSW: nằm trong bộ nhớ, tải lại trang là mất. Chỉ người dùng mẫu bên dưới tìm được.

const id = (n: number) => `66f5a1b2c3d4e5f6${n.toString(16).padStart(8, '0')}`
const slug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replaceAll(' ', '.')

const FRIEND_NAMES = [
  'An Nguyễn', 'Bảo Trần', 'Châu Lê', 'Dũng Phạm', 'Đạt Hoàng', 'Giang Vũ', 'Hà Đặng', 'Hiếu Bùi', 'Khánh Đỗ',
  'Linh Ngô', 'Long Dương', 'Mỹ Lý', 'Nam Phan', 'Ngọc Võ', 'Phúc Huỳnh', 'Quân Trương', 'Quỳnh Đinh', 'Sơn Mai',
  'Thảo Lâm', 'Thịnh Hồ', 'Trang Cao', 'Tùng Tạ', 'Uyên Châu', 'Vy Kiều', 'Yến Lương',
]

/** Người dùng mẫu theo email; ba email đặc biệt dùng để thử các nhánh lỗi */
export const SPECIAL = { sender: 'minh@webchat.test', hidden: 'hidden@webchat.test', limit: 'limit@webchat.test' }

const friendUsers = FRIEND_NAMES.map((name, i) => makeUser(id(100 + i), `${slug(name)}@webchat.test`, name))
const lan = makeUser(id(200), 'lan@webchat.test', 'Lan Hương')
const hung = makeUser(id(201), 'hung@webchat.test', 'Hùng Cường')
const mai = makeUser(id(202), 'mai@webchat.test', 'Mai Anh')
const minh = makeUser(id(203), SPECIAL.sender, 'Minh Tuấn')
const limitUser = makeUser(id(204), SPECIAL.limit, 'Giới Hạn')
const hiddenUser = makeUser(id(205), SPECIAL.hidden, 'Người Ẩn')

const directory = [demoUser, ...friendUsers, lan, hung, mai, minh, limitUser, hiddenUser]

export const userById = (userId: string) => directory.find((u) => u.id === userId)
export const userByEmail = (email: string) => directory.find((u) => u.email === email)
export const summary = ({ id, displayName, avatarUrl }: Me): UserSummary => ({ id, displayName, avatarUrl })

const pair = (a: string, b: string) => [a, b].sort().join(':')
const friendships = new Set(friendUsers.map((u) => pair(demoUser.id, u.id)))
export const requests: FriendRequest[] = []

export const areFriends = (a: string, b: string) => friendships.has(pair(a, b))
export const unfriend = (a: string, b: string) => friendships.delete(pair(a, b))
export const friendsOf = (userId: string) =>
  directory.filter((u) => u.id !== userId && areFriends(userId, u.id)).sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'))

export const pendingRequest = (from: string, to: string) =>
  requests.find((r) => r.status === 'pending' && r.from.id === from && r.to.id === to)

export function relation(me: string, other: string): { relation: RelationStatus; requestId: string | null } {
  if (me === other) return { relation: 'self', requestId: null }
  if (areFriends(me, other)) return { relation: 'friend', requestId: null }
  const out = pendingRequest(me, other)
  if (out) return { relation: 'outgoing_request', requestId: out.id }
  const inc = pendingRequest(other, me)
  if (inc) return { relation: 'incoming_request', requestId: inc.id }
  return { relation: 'none', requestId: null }
}

export function addRequest(from: Me, to: Me, ageMs = 0): FriendRequest {
  const request: FriendRequest = {
    id: crypto.randomUUID().replaceAll('-', '').slice(0, 24),
    from: summary(from),
    to: summary(to),
    status: 'pending',
    createdAt: new Date(Date.now() - ageMs).toISOString(),
  }
  requests.unshift(request)
  return request
}

export function accept(request: FriendRequest) {
  request.status = 'accepted'
  friendships.add(pair(request.from.id, request.to.id))
}

addRequest(hung, demoUser, 2 * 3600_000)
addRequest(lan, demoUser, 5 * 60_000)
addRequest(demoUser, mai, 86_400_000)
