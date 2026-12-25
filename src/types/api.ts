// Tạm viết tay theo docs/plan/05-api-contract.md; sẽ thay bằng api.gen.ts sinh từ OpenAPI

export type UserSettings = {
  language: 'vi' | 'en'
  theme: 'light' | 'dark' | 'system'
  whoCanMessage: 'everyone' | 'friends'
  soundEnabled: boolean
}

export type Me = {
  id: string
  displayName: string
  avatarUrl: string | null
  email: string
  emailVerified: boolean
  bio: string | null
  authProviders: ('password' | 'google')[]
  settings: UserSettings
  createdAt: string
}

export type AuthResponse = {
  accessToken: string
  accessTokenExpiresIn: number
  user: Me
  isNewUser?: boolean
}

export type RegisterRequest = {
  email: string
  password: string
  displayName: string
  language: 'vi' | 'en'
}

/** 202 của /auth/register và /auth/register/resend-otp */
export type RegisterResponse = {
  email: string
  otpExpiresAt: string
  resendAvailableAt: string
}

export type ApiErrorBody = {
  error: {
    code: string
    message: string
    details?: Record<string, unknown>
  }
}

export type UserSummary = Pick<Me, 'id' | 'displayName' | 'avatarUrl'>

export type FriendRequest = {
  id: string
  from: UserSummary
  to: UserSummary
  status: 'pending' | 'accepted' | 'declined' | 'cancelled'
  createdAt: string
}

export type RelationStatus = 'none' | 'friend' | 'outgoing_request' | 'incoming_request' | 'self'

/** Danh sách phân trang cursor (contract mục 0) */
export type Page<T> = { items: T[]; nextCursor: string | null }

export type UserSearchResult = { user: UserSummary; relation: RelationStatus; requestId: string | null }

export type UpdateMeRequest = { displayName?: string; bio?: string | null }

/** Vỏ sự kiện trên /user/queue/events (contract mục 3.3) */
export type RealtimeEvent = { type: string; ts: string; data: unknown }

export type Message = {
  id: string
  conversationId: string
  seq: number
  clientMsgId: string | null
  sender: UserSummary | null
  type: 'text' | 'image' | 'video' | 'file' | 'system'
  content: string | null
  recalled: boolean
  createdAt: string
}

export type MessagePreview = Pick<Message, 'id' | 'seq' | 'sender' | 'type' | 'recalled' | 'createdAt'> & {
  text: string | null
}

export type Conversation = {
  id: string
  type: 'direct' | 'group'
  name: string | null
  avatarUrl: string | null
  peer: UserSummary | null
  memberCount: number
  lastMessage: MessagePreview | null
  lastSeq: number
  me: { lastReadSeq: number; unreadCount: number; mutedUntil: string | null }
  status: 'active' | 'dissolved'
  updatedAt: string
}

export type Member = {
  user: UserSummary
  role: 'owner' | 'member'
  joinedAt: string
  lastReadSeq: number
  lastDeliveredSeq: number
}

/** GET /conversations/{id}/messages: items theo seq tăng dần */
export type MessagePage = { items: Message[]; hasMore: boolean }

/** /user/queue/acks (contract mục 3.2) */
export type MessageAck =
  | { clientMsgId: string; ok: true; message: Message }
  | { clientMsgId: string; ok: false; error: { code: string; details?: Record<string, unknown> } }
