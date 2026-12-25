import { Camera, Info, Loader2, LogOut, Trash2, UserPlus } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ListError, SkeletonRows } from '@/components/common/ListState'
import { PersonRow } from '@/components/common/PersonRow'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useSession } from '@/stores/session'
import type { Conversation, UserSummary } from '@/types/api'

import { useAddMembers, useDissolveGroup, useGroupAvatar, useLeaveGroup, useMembers, useRemoveMember, useRenameGroup } from '../api'
import { IMAGE_TYPES } from '../logic'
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
      <DialogContent side="right" aria-describedby={undefined} className="overflow-y-auto">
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
  // Nhóm đã giải tán chỉ còn xem được
  const active = c.status === 'active'
  const isOwner = active && c.ownerId === myId
  const name = c.name ?? ''

  return (
    <>
      <div className="flex flex-col items-center gap-2 pt-4 text-center">
        <UserAvatar user={{ displayName: name, avatarUrl: c.avatarUrl }} size="lg" />
        <DialogTitle className="break-words">{name}</DialogTitle>
        <DialogDescription>{t('group.members', { count: c.memberCount })}</DialogDescription>
      </div>

      {isOwner && !adding && <OwnerEdit conversation={c} />}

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

      <div className="min-h-32 grow overflow-y-auto">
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

      {active && !adding && <ExitActions conversation={c} />}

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

function OwnerEdit({ conversation: c }: { conversation: Conversation }) {
  const { t } = useTranslation('chat')
  const rename = useRenameGroup(c.id)
  const avatar = useGroupAvatar(c.id)
  const picker = useRef<HTMLInputElement>(null)
  /** null: chưa sửa, hiện tên hiện tại (cập nhật theo sự kiện) */
  const [draft, setDraft] = useState<string | null>(null)

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (draft !== null) rename.mutate(draft.trim(), { onSuccess: () => setDraft(null) })
      }}
    >
      <div className="flex gap-2">
        <Input
          value={draft ?? c.name ?? ''}
          maxLength={100}
          aria-label={t('group.rename')}
          placeholder={t('group.namePlaceholder')}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button type="submit" variant="outline" disabled={draft === null || draft.trim() === c.name || rename.isPending}>
          {rename.isPending && <Loader2 className="animate-spin" />}
          {t('group.save')}
        </Button>
      </div>
      <Button type="button" variant="outline" disabled={avatar.isPending} onClick={() => picker.current?.click()}>
        {avatar.isPending ? <Loader2 className="animate-spin" /> : <Camera />}
        {t('group.changeAvatar')}
      </Button>
      <input
        ref={picker}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) avatar.mutate(file)
          e.target.value = ''
        }}
      />
    </form>
  )
}

/** Rời nhóm (trưởng nhóm chọn người kế nhiệm trước) và giải tán (xác nhận hai lần) */
function ExitActions({ conversation: c }: { conversation: Conversation }) {
  const { t } = useTranslation('chat')
  const { t: tc } = useTranslation('common')
  const navigate = useNavigate()
  const myId = useSession((s) => s.user?.id)
  const isOwner = c.ownerId === myId
  const others = useMembers(c.id).data?.filter((m) => m.user.id !== myId) ?? []
  const leave = useLeaveGroup(c.id, () => void navigate('/'))
  const dissolve = useDissolveGroup(c.id)
  const [choosing, setChoosing] = useState(false)
  const [newOwnerId, setNewOwnerId] = useState('')
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [dissolveStep, setDissolveStep] = useState<0 | 1 | 2>(0)
  const newOwner = others.find((m) => m.user.id === newOwnerId)
  // Đóng hộp bước này không được huỷ bước kế vừa mở
  const closeStep = (step: 1 | 2) => setDissolveStep((current) => (current === step ? 0 : current))

  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-line pt-3">
      {choosing ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-semibold">{t('group.chooseOwner')}</legend>
          <div className="max-h-48 overflow-y-auto">
            {others.map((m) => (
              <label key={m.user.id} className="flex cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-accent">
                <input
                  type="radio"
                  name="new-owner"
                  className="size-4 shrink-0 accent-primary"
                  checked={newOwnerId === m.user.id}
                  onChange={() => setNewOwnerId(m.user.id)}
                />
                <span className="min-w-0 grow">
                  <PersonRow user={m.user} />
                </span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setChoosing(false)}>
              {tc('cancel')}
            </Button>
            <Button variant="gradient" disabled={!newOwner || leave.isPending} onClick={() => setConfirmLeave(true)}>
              {t('group.leave')}
            </Button>
          </div>
        </fieldset>
      ) : (
        <>
          {/* Trưởng nhóm còn một mình thì không có ai để chuyển quyền, chỉ giải tán được */}
          {(!isOwner || others.length > 0) && (
            <Button variant="outline" disabled={leave.isPending} onClick={() => (isOwner ? setChoosing(true) : setConfirmLeave(true))}>
              <LogOut />
              {t('group.leave')}
            </Button>
          )}
          {isOwner && (
            <Button variant="outline" className="text-danger" disabled={dissolve.isPending} onClick={() => setDissolveStep(1)}>
              <Trash2 />
              {t('group.dissolve')}
            </Button>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmLeave}
        title={t('group.leaveTitle')}
        body={newOwner && isOwner ? t('group.leaveTransferBody', { name: newOwner.user.displayName }) : t('group.leaveBody')}
        action={t('group.leave')}
        onCancel={() => setConfirmLeave(false)}
        onConfirm={() => {
          setConfirmLeave(false)
          leave.mutate(isOwner ? newOwnerId : undefined)
        }}
      />
      <ConfirmDialog
        open={dissolveStep === 1}
        title={t('group.dissolveTitle')}
        body={t('group.dissolveBody')}
        action={t('group.continue')}
        onCancel={() => closeStep(1)}
        onConfirm={() => setDissolveStep(2)}
      />
      <ConfirmDialog
        open={dissolveStep === 2}
        title={t('group.dissolveFinalTitle')}
        body={t('group.dissolveFinalBody', { name: c.name })}
        action={t('group.dissolve')}
        onCancel={() => closeStep(2)}
        onConfirm={() => {
          setDissolveStep(0)
          dissolve.mutate()
        }}
      />
    </div>
  )
}
