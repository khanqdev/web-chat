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

export type ReactionType = 'like' | 'love' | 'haha' | 'wow' | 'sad' | 'angry'

export type SystemEvent = {
  event:
    | 'group.created'
    | 'member.added'
    | 'member.removed'
    | 'member.left'
    | 'group.renamed'
    | 'group.avatarChanged'
    | 'owner.transferred'
    | 'group.dissolved'
  actor: UserSummary
  targets: UserSummary[]
  data: Record<string, string>
}

export type Attachment = {
  fileId: string
  name: string
  mimeType: string
  size: number
  /** presigned GET, hết hạn sau 1 giờ */
  url: string
  thumbUrl: string | null
  width: number | null
  height: number | null
  durationSec: number | null
}

export type UploadPurpose = 'attachment' | 'group_avatar'

/** 201 của POST /uploads (contract mục 2.6) */
export type UploadTicket = {
  fileId: string
  uploadUrl: string
  method: 'PUT'
  headers: Record<string, string>
  expiresAt: string
}

/** sender/preview null: tin gốc đã thu hồi hoặc gửi trước khi người xem vào nhóm */
export type ReplyRef = {
  id: string
  seq: number
  sender: UserSummary | null
  preview: string | null
  type: 'text' | 'image' | 'video' | 'file' | 'system'
}

export type Message = {
  id: string
  conversationId: string
  seq: number
  clientMsgId: string | null
  sender: UserSummary | null
  type: 'text' | 'image' | 'video' | 'file' | 'system'
  content: string | null
  attachments: Attachment[]
  system: SystemEvent | null
  replyTo: ReplyRef | null
  reactions: Partial<Record<ReactionType, number>>
  myReaction: ReactionType | null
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
  ownerId: string | null
  memberCount: number
  lastMessage: MessagePreview | null
  lastSeq: number
  me: { role: 'owner' | 'member' | null; lastReadSeq: number; unreadCount: number; mutedUntil: string | null }
  status: 'active' | 'dissolved'
  updatedAt: string
  /** Chỉ ở client: mình đã rời hoặc bị xoá khỏi nhóm, giữ lịch sử đã tải ở chế độ chỉ đọc */
  removed?: 'left' | 'removed'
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

export type SearchResult = {
  friends: UserSummary[]
  groups: Conversation[]
}
