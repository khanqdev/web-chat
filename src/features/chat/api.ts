import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { errorMessage } from '@/lib/errors'
import { http } from '@/lib/http'
import { qk } from '@/lib/query-keys'
import type { Conversation, Member, MessagePage, Page } from '@/types/api'

export function useConversations() {
  return useInfiniteQuery({
    queryKey: qk.conversations,
    queryFn: ({ pageParam }) =>
      http<Page<Conversation>>(`/conversations?limit=20${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })
}

export function useConversation(id: string) {
  return useQuery({ queryKey: qk.conversation(id), queryFn: () => http<Conversation>(`/conversations/${id}`) })
}

export function useMessages(id: string) {
  return useInfiniteQuery({
    queryKey: qk.messages(id),
    queryFn: ({ pageParam }) =>
      http<MessagePage>(`/conversations/${id}/messages?limit=30${pageParam ? `&beforeSeq=${pageParam}` : ''}`),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.items[0]?.seq : undefined),
  })
}

export function useMembers(id: string) {
  return useQuery({
    queryKey: qk.members(id),
    // Contract chưa nói rõ trả mảng hay { items }: nhận cả hai
    queryFn: async () => {
      const res = await http<Member[] | { items: Member[] }>(`/conversations/${id}/members`)
      return Array.isArray(res) ? res : res.items
    },
  })
}

export function useOpenDirect() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => http<Conversation>('/conversations/direct', { method: 'POST', body: { userId } }),
    onSuccess: (conversation) => qc.setQueryData(qk.conversation(conversation.id), conversation),
    onError: (error) => toast.error(errorMessage(error)),
  })
}
