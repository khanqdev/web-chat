export const qk = {
  friends: ['friends'] as const,
  friendRequests: (dir: 'incoming' | 'outgoing') => ['friendRequests', dir] as const,
  userSearch: (email: string) => ['userSearch', email] as const,
}
