import { QueryClient } from '@tanstack/react-query'

import { ApiError } from '@/lib/http'
import { useSession } from '@/stores/session'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Không thử lại với lỗi 4xx (sai dữ liệu, không có quyền…)
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
    },
    mutations: { retry: false },
  },
})

// Đăng xuất: xoá cache để người dùng kế tiếp không thấy dữ liệu của người trước
useSession.subscribe((state, prev) => {
  if (prev.accessToken && !state.accessToken) queryClient.clear()
})
