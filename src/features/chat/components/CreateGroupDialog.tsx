import { Loader2, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import { useCreateGroup } from '../api'
import { FriendPicker } from './FriendPicker'

const MIN_OTHERS = 2
const MAX_OTHERS = 99

export function CreateGroupDialog() {
  const { t } = useTranslation('chat')
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        aria-label={t('group.create')}
        className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl bg-accent-gradient text-white outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        <Plus className="size-4.5" />
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{t('group.create')}</DialogTitle>
        {/* Nằm trong content nên đóng hộp thoại là bỏ dữ liệu đã nhập */}
        <CreateGroupForm onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function CreateGroupForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation('chat')
  const navigate = useNavigate()
  const create = useCreateGroup()
  const [name, setName] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const valid = selected.length >= MIN_OTHERS && selected.length <= MAX_OTHERS

  return (
    <form
      className="flex min-h-0 flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid || create.isPending) return
        create.mutate(
          { name: name.trim() || undefined, memberIds: selected },
          {
            onSuccess: (c) => {
              onDone()
              void navigate(`/c/${c.id}`)
            },
          },
        )
      }}
    >
      <Label htmlFor="group-name">{t('group.name')}</Label>
      <Input id="group-name" value={name} maxLength={100} placeholder={t('group.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
      <FriendPicker selected={selected} onChange={setSelected} />
      <DialogDescription aria-live="polite">{t('group.selected', { count: selected.length, min: MIN_OTHERS })}</DialogDescription>
      <Button type="submit" variant="gradient" disabled={!valid || create.isPending}>
        {create.isPending && <Loader2 className="animate-spin" />}
        {t('group.submit')}
      </Button>
    </form>
  )
}
