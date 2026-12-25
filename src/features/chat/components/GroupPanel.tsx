import { Info, Loader2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ListError, SkeletonRows } from '@/components/common/ListState'
import { PersonRow } from '@/components/common/PersonRow'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useSession } from '@/stores/session'
import type { Conversation, UserSummary } from '@/types/api'

import { useAddMembers, useMembers, useRemoveMember } from '../api'
import { FriendPicker } from './FriendPicker'

export function GroupPanel({ conversation: c }: { conversation: Conversation }) {
  const { t } = useTranslation('chat')

  return (
    <Dialog>
      <DialogTrigger
        aria-label={t('group.info')}
        className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring"
      >
        <Info className="size-4.5" />
      </DialogTrigger>
      <DialogContent side="right" aria-describedby={undefined}>
        <PanelBody conversation={c} />
      </DialogContent>
    </Dialog>
  )
}

function PanelBody({ conversation: c }: { conversation: Conversation }) {
  const { t } = useTranslation('chat')
  const { t: tc } = useTranslation('common')
  const myId = useSession((s) => s.user?.id)
  const members = useMembers(c.id)
  const remove = useRemoveMember(c.id)
  const add = useAddMembers(c.id)
  const [adding, setAdding] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [target, setTarget] = useState<UserSummary | null>(null)
  const isOwner = c.ownerId === myId
  const name = c.name ?? ''

  return (
    <>
      <div className="flex flex-col items-center gap-2 pt-4 text-center">
        <UserAvatar user={{ displayName: name, avatarUrl: c.avatarUrl }} size="lg" />
        <DialogTitle className="break-words">{name}</DialogTitle>
        <DialogDescription>{t('group.members', { count: c.memberCount })}</DialogDescription>
      </div>

      {isOwner && !adding && (
        <Button
          variant="outline"
          onClick={() => {
            setSelected([])
            setAdding(true)
          }}
        >
          <UserPlus />
          {t('group.add')}
        </Button>
      )}

      <div className="min-h-0 grow overflow-y-auto">
        {adding ? (
          <div className="flex flex-col gap-3">
            <FriendPicker selected={selected} onChange={setSelected} exclude={members.data?.map((m) => m.user.id)} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAdding(false)}>
                {tc('cancel')}
              </Button>
              <Button
                variant="gradient"
                disabled={selected.length === 0 || add.isPending}
                onClick={() => add.mutate(selected, { onSuccess: () => setAdding(false) })}
              >
                {add.isPending && <Loader2 className="animate-spin" />}
                {t('group.addSubmit', { count: selected.length })}
              </Button>
            </div>
          </div>
        ) : members.isPending ? (
          <SkeletonRows count={4} />
        ) : !members.data ? (
          <ListError error={members.error} onRetry={() => void members.refetch()} />
        ) : (
          <ul aria-label={t('group.memberList')}>
            {members.data.map((m) => (
              <li key={m.user.id}>
                <PersonRow
                  user={m.user}
                  subtitle={m.role === 'owner' ? t('group.owner') : undefined}
                  actions={
                    isOwner &&
                    m.user.id !== myId && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={remove.isPending && remove.variables === m.user.id}
                        aria-label={t('group.removeName', { name: m.user.displayName })}
                        onClick={() => setTarget(m.user)}
                      >
                        {t('group.remove')}
                      </Button>
                    )
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={target !== null}
        title={t('group.removeTitle')}
        body={t('group.removeBody', { name: target?.displayName })}
        action={t('group.remove')}
        onCancel={() => setTarget(null)}
        onConfirm={() => {
          if (target) remove.mutate(target.id)
          setTarget(null)
        }}
      />
    </>
  )
}
