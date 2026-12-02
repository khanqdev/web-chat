import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { ApiError, http } from '@/lib/http'
import i18n from '@/lib/i18n'
import { errorMessage } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import type { FriendRequest, Page, UserSearchResult, UserSummary } from '@/types/api'

type Direction = 'incoming' | 'outgoing'

const PAGE_SIZE = 20
const REQUESTS_LIMIT = 100

/** FRIEND_REQUEST_LIMIT kèm Retry-After thì báo số giờ chờ; còn lại dịch theo mã lỗi */
function friendError(error: unknown) {
  if (error instanceof ApiError && error.code === 'FRIEND_REQUEST_LIMIT') {
    const sec = Number(error.details.retryAfterSec ?? 0)
    if (sec > 0) return i18n.t('friends:limit.retryIn', { hours: Math.ceil(sec / 3600) })
  }
  return errorMessage(error)
}

export function patchRequests(qc: QueryClient, dir: Direction, update: (items: FriendRequest[]) => FriendRequest[]) {
  qc.setQueryData<Page<FriendRequest>>(qk.friendRequests(dir), (p) => p && { ...p, items: update(p.items) })
}

export const refreshSearch = (qc: QueryClient) => qc.invalidateQueries({ queryKey: ['userSearch'] })

export function useFriends() {
  return useInfiniteQuery({
    queryKey: qk.friends,
    queryFn: ({ pageParam }) =>
      http<Page<UserSummary>>(`/friends?limit=${PAGE_SIZE}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })
}

export function useFriendRequests(direction: Direction) {
  return useQuery({
    queryKey: qk.friendRequests(direction),
    queryFn: () => http<Page<FriendRequest>>(`/friend-requests?direction=${direction}&limit=${REQUESTS_LIMIT}`),
  })
}

/** Số lời mời đến đang chờ cho huy hiệu; có trang kế thì coi như > 99 */
export function useIncomingRequestCount() {
  const { data } = useFriendRequests('incoming')
  return data ? (data.nextCursor ? REQUESTS_LIMIT : data.items.length) : 0
}

/** 404 là dữ liệu (không tìm thấy), không phải lỗi */
export function useUserSearch(email: string) {
  return useQuery({
    queryKey: qk.userSearch(email),
    queryFn: async () => {
      try {
        return await http<UserSearchResult>(`/users/search?email=${encodeURIComponent(email)}`)
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null
        throw error
      }
    },
    enabled: !!email,
    retry: false,
    staleTime: 0,
  })
}

export function useSendRequest() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (toUserId: string) => http<FriendRequest>('/friend-requests', { method: 'POST', body: { toUserId } }),
    onSuccess: (request) => {
      if (request.status === 'accepted') {
        patchRequests(qc, 'incoming', (items) => items.filter((r) => r.from.id !== request.to.id))
        void qc.invalidateQueries({ queryKey: qk.friends })
        toast.success(i18n.t('friends:nowFriends'))
      } else {
        patchRequests(qc, 'outgoing', (items) => [request, ...items])
      }
    },
    onError: (error) => toast.error(friendError(error)),
    onSettled: () => refreshSearch(qc),
  })
}

/** Accept / decline / withdraw: bi quan (chỉ đổi cache khi server xác nhận); 404 nghĩa là đã được xử lý ở nơi khác */
function useRequestAction<T>(direction: Direction, call: (id: string) => Promise<T>, onDone?: (result: T) => void) {
  const qc = useQueryClient()
  const drop = (id: string) => patchRequests(qc, direction, (items) => items.filter((r) => r.id !== id))
  return useMutation({
    mutationFn: call,
    onSuccess: (result, id) => {
      drop(id)
      onDone?.(result)
    },
    onError: (error, id) => {
      if (error instanceof ApiError && error.code === 'NOT_FOUND') drop(id)
      toast.error(friendError(error))
    },
    onSettled: () => refreshSearch(qc),
  })
}

export function useAcceptRequest() {
  const qc = useQueryClient()
  return useRequestAction(
    'incoming',
    (id) => http<FriendRequest>(`/friend-requests/${id}/accept`, { method: 'POST' }),
    (request) => {
      void qc.invalidateQueries({ queryKey: qk.friends })
      toast.success(i18n.t('friends:requests.accepted', { name: request.from.displayName }))
    },
  )
}

export function useDeclineRequest() {
  return useRequestAction('incoming', (id) => http<void>(`/friend-requests/${id}/decline`, { method: 'POST' }))
}

export function useWithdrawRequest() {
  return useRequestAction('outgoing', (id) => http<void>(`/friend-requests/${id}`, { method: 'DELETE' }))
}

export function useUnfriend() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => http<void>(`/friends/${userId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.friends })
      toast.success(i18n.t('friends:friends.unfriended'))
    },
    onError: (error) => toast.error(friendError(error)),
    onSettled: () => refreshSearch(qc),
  })
}
