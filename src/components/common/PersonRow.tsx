import type { ReactNode } from 'react'

import { UserAvatar } from '@/components/common/UserAvatar'
import type { UserSummary } from '@/types/api'

/** Một dòng người dùng: avatar, tên, phụ đề và vùng nút thao tác */
export function PersonRow({
  user,
  subtitle,
  actions,
}: {
  user: UserSummary
  subtitle?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex items-center gap-3 py-2">
      <UserAvatar user={user} />
      <div className="min-w-0 grow">
        <p className="truncate font-medium">{user.displayName}</p>
        {subtitle && <p className="truncate text-[0.8125rem] text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}
