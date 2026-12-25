import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { errorMessage } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { useSession } from '@/stores/session'

import { pushSupported, subscribe, syncPush } from './push'

/** Trạng thái push của người đang đăng nhập; lỗi (vd. 503) thì không mời bật */
export function usePushStatus() {
  const userId = useSession((s) => s.user?.id)
  return useQuery({
    queryKey: qk.push(userId ?? ''),
    queryFn: () => syncPush(userId!),
    enabled: !!userId && pushSupported(),
    staleTime: Infinity,
    retry: false,
  })
}

/** Gọi trực tiếp từ cú bấm: trình duyệt chỉ cho xin quyền khi có thao tác người dùng */
export function useEnablePush() {
  const qc = useQueryClient()
  const userId = useSession((s) => s.user?.id)
  return useMutation({
    mutationFn: async (publicKey: string) => {
      if ((await Notification.requestPermission()) !== 'granted') return false
      await subscribe(publicKey, userId!)
      return true
    },
    onSuccess: (subscribed, publicKey) => qc.setQueryData(qk.push(userId!), { publicKey, subscribed }),
    onError: (error) => toast.error(errorMessage(error)),
  })
}
