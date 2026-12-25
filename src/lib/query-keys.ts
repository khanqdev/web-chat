export const qk = {
  push: (userId: string) => ['push', userId] as const,
  search: (q: string) => ['search', q] as const,
  friends: ['friends'] as const,
  friendRequests: (dir: 'incoming' | 'outgoing') => ['friendRequests', dir] as const,
  userSearch: (email: string) => ['userSearch', email] as const,
  conversations: ['conversations'] as const,
  conversation: (id: string) => ['conversation', id] as const,
  messages: (id: string) => ['messages', id] as const,
  members: (id: string) => ['members', id] as const,
}
