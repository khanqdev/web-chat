import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { errorMessage } from '@/lib/errors'
import { http } from '@/lib/http'
import { qk } from '@/lib/query-keys'
import type { Conversation, Member, Message, MessagePage, Page, ReactionType, SearchResult } from '@/types/api'

import { patchList, patchMessages } from './cache'
import { applyReaction, applyRecall, recallPreview, removeConversation, replaceConversation } from './logic'
import { uploadFile } from './upload'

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

export function useSearch(q: string) {
  return useQuery({
    queryKey: qk.search(q),
    queryFn: () => http<SearchResult>(`/search?q=${encodeURIComponent(q)}&limit=10`),
    enabled: !!q,
    // Giữ kết quả cũ khi đang gõ tiếp để không nháy
    placeholderData: keepPreviousData,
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

function storeConversation(qc: QueryClient, conversation: Conversation) {
  qc.setQueryData(qk.conversation(conversation.id), conversation)
  patchList(qc, (list) => replaceConversation(list, conversation))
  void qc.invalidateQueries({ queryKey: qk.members(conversation.id) })
}

const toastError = (error: unknown) => void toast.error(errorMessage(error))

export function useCreateGroup() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { name?: string; memberIds: string[] }) =>
      http<Conversation>('/conversations/group', { method: 'POST', body }),
    onSuccess: (conversation) => storeConversation(qc, conversation),
    onError: toastError,
  })
}

export function useAddMembers(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userIds: string[]) =>
      http<Conversation>(`/conversations/${id}/members`, { method: 'POST', body: { userIds } }),
    onSuccess: (conversation) => storeConversation(qc, conversation),
    onError: toastError,
  })
}

export function useRemoveMember(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => http<void>(`/conversations/${id}/members/${userId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.members(id) })
      void qc.invalidateQueries({ queryKey: qk.conversation(id) })
    },
    onError: toastError,
  })
}

export function useRenameGroup(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => http<Conversation>(`/conversations/${id}`, { method: 'PATCH', body: { name } }),
    onSuccess: (conversation) => storeConversation(qc, conversation),
    onError: toastError,
  })
}

export function useGroupAvatar(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (file: File) => {
      const { fileId } = await uploadFile(file, 'group_avatar')
      return http<Conversation>(`/conversations/${id}`, { method: 'PATCH', body: { avatarFileId: fileId } })
    },
    onSuccess: (conversation) => storeConversation(qc, conversation),
    onError: toastError,
  })
}

export function useLeaveGroup(id: string, onLeft: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (newOwnerId: string | undefined) =>
      http<void>(`/conversations/${id}/leave`, { method: 'POST', body: { newOwnerId } }),
    onSuccess: () => {
      qc.setQueryData<Conversation>(qk.conversation(id), (c) => c && { ...c, removed: 'left' })
      patchList(qc, (list) => removeConversation(list, id))
      onLeft()
    },
    onError: toastError,
  })
}

export function useDissolveGroup(id: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => http<void>(`/conversations/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.setQueryData<Conversation>(qk.conversation(id), (c) => c && { ...c, status: 'dissolved' })
      void qc.invalidateQueries({ queryKey: qk.conversations })
    },
    onError: toastError,
  })
}

export function useRecall() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (messageId: string) => http<Message>(`/messages/${messageId}/recall`, { method: 'POST' }),
    onSuccess: ({ conversationId, id }) => {
      patchMessages(qc, conversationId, (data) => applyRecall(data, id))
      patchList(qc, (list) => recallPreview(list, conversationId, id))
    },
    onError: toastError,
  })
}

/** type null: gỡ reaction của mình */
export function useReact() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ messageId, type }: { messageId: string; type: ReactionType | null }) =>
      http<Message>(`/messages/${messageId}/reaction`, type ? { method: 'PUT', body: { type } } : { method: 'DELETE' }),
    onSuccess: ({ conversationId, id, reactions, myReaction }) =>
      patchMessages(qc, conversationId, (data) => applyReaction(data, id, reactions, myReaction)),
    onError: toastError,
  })
}
