import { useState } from 'react'

import { cn } from '@/lib/utils'
import type { UserSummary } from '@/types/api'

const SIZES = { sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-20 text-2xl' } as const

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return letters.map((w) => Array.from(w)[0]).join('').toUpperCase()
}

/** Ảnh đại diện; thiếu ảnh hoặc ảnh lỗi thì hiện chữ cái đầu trên nền gradient */
export function UserAvatar({
  user,
  size = 'md',
  className,
}: {
  user: Pick<UserSummary, 'displayName' | 'avatarUrl'>
  size?: keyof typeof SIZES
  className?: string
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const showImage = user.avatarUrl && failedUrl !== user.avatarUrl

  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-full bg-accent-gradient font-semibold text-white',
        SIZES[size],
        className,
      )}
    >
      {showImage ? (
        <img src={user.avatarUrl!} alt="" className="size-full object-cover" onError={() => setFailedUrl(user.avatarUrl)} />
      ) : (
        initials(user.displayName)
      )}
    </span>
  )
}
