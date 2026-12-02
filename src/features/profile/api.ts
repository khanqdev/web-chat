import { useMutation } from '@tanstack/react-query'

import { http } from '@/lib/http'
import { useSession } from '@/stores/session'
import type { Me, UpdateMeRequest } from '@/types/api'

export function useUpdateProfile() {
  const setUser = useSession((s) => s.setUser)
  return useMutation({
    mutationFn: (body: UpdateMeRequest) => http<Me>('/users/me', { method: 'PATCH', body }),
    onSuccess: setUser,
  })
}
