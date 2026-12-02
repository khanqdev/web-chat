import { create } from 'zustand'

type Status = 'idle' | 'connecting' | 'connected' | 'disconnected'

// Trạng thái socket của tab này (không phải dữ liệu server)
type ConnectionState = {
  status: Status
  /** Đã từng kết nối được: dùng để phân biệt kết nối lại (cần đồng bộ) với kết nối đầu */
  everConnected: boolean
  setStatus: (status: Exclude<Status, 'idle'>) => void
  reset: () => void
}

export const useConnection = create<ConnectionState>()((set) => ({
  status: 'idle',
  everConnected: false,
  setStatus: (status) => set((s) => ({ status, everConnected: s.everConnected || status === 'connected' })),
  reset: () => set({ status: 'idle', everConnected: false }),
}))
