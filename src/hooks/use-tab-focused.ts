import { useEffect, useState } from 'react'

const read = () => document.visibilityState === 'visible' && document.hasFocus()

/** Tab đang hiện và đang được focus */
export function useTabFocused() {
  const [focused, setFocused] = useState(read)
  useEffect(() => {
    const update = () => setFocused(read())
    update()
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return focused
}
