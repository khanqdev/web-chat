import { useEffect, useState } from 'react'

/** Bắt đầu từ chuỗi rỗng nên ký tự đầu tiên cũng được chờ */
export function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return debounced
}
