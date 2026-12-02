import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useBlocker } from 'react-router'
import { toast } from 'sonner'

import { FormAlert, FormField, SubmitButton } from '@/components/common/FormParts'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '@/lib/errors'
import { fieldAria } from '@/lib/form'
import { useSession } from '@/stores/session'
import type { Me } from '@/types/api'

import { useUpdateProfile } from '../api'
import { BIO_MAX, profileSchema, type ProfileInput } from '../schema'
import { UnsavedChangesDialog } from './UnsavedChangesDialog'

const toValues = (user: Me): ProfileInput => ({ displayName: user.displayName, bio: user.bio ?? '' })

export function ProfileForm({ user }: { user: Me }) {
  const { t } = useTranslation('profile')
  const update = useUpdateProfile()
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isDirty },
  } = useForm<ProfileInput>({ resolver: zodResolver(profileSchema), defaultValues: toValues(user) })

  // Đăng xuất làm mất phiên: không chặn lúc đó, nếu không dialog sẽ kẹt khi AppShell chuyển trang
  const blocker = useBlocker(() => isDirty && !!useSession.getState().accessToken)

  useEffect(() => {
    if (!isDirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isDirty])

  const onSubmit = handleSubmit(({ displayName, bio }) => {
    update.mutate(
      { displayName, bio: bio.trim() },
      {
        onSuccess: (me) => {
          reset(toValues(me))
          toast.success(t('saved'))
        },
      },
    )
  })

  const bioLength = useWatch({ control, name: 'bio' }).length

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <UserAvatar user={user} size="lg" />
        <h1 className="text-2xl font-bold">{t('title')}</h1>
      </div>

      <FormField id="email" label={t('email')} ns="profile">
        <Input
          id="email"
          value={user.email}
          readOnly
          aria-readonly="true"
          aria-describedby="email-hint"
          className="h-11 rounded-[0.875rem]"
        />
        <p id="email-hint" className="text-[0.8125rem] text-muted-foreground">
          {t('emailReadOnly')}
        </p>
      </FormField>

      <FormField id="displayName" label={t('displayName')} error={errors.displayName?.message} ns="profile">
        <Input
          autoComplete="nickname"
          className="h-11 rounded-[0.875rem]"
          {...fieldAria('displayName', errors.displayName?.message)}
          {...register('displayName')}
        />
      </FormField>

      <FormField id="bio" label={t('bio')} error={errors.bio?.message} ns="profile">
        <Textarea
          rows={3}
          placeholder={t('bioPlaceholder')}
          className="rounded-[0.875rem]"
          {...fieldAria('bio', errors.bio?.message)}
          {...register('bio')}
        />
        <p className="text-right text-[0.8125rem] text-muted-foreground" aria-hidden="true">
          {t('bioCounter', { count: bioLength, max: BIO_MAX })}
        </p>
      </FormField>

      <FormAlert>{update.isError ? errorMessage(update.error) : null}</FormAlert>

      <SubmitButton pending={update.isPending} disabled={!isDirty} label={t('save')} pendingLabel={t('saving')} />

      <UnsavedChangesDialog
        open={blocker.state === 'blocked'}
        onStay={() => blocker.state === 'blocked' && blocker.reset()}
        onDiscard={() => blocker.state === 'blocked' && blocker.proceed()}
      />
    </form>
  )
}
