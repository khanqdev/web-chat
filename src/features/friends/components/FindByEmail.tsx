import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { FormField } from '@/components/common/FormParts'
import { PersonRow } from '@/components/common/PersonRow'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { errorMessage } from '@/lib/errors'
import { fieldAria } from '@/lib/form'

import { useUserSearch } from '../api'
import { searchSchema, type SearchInput } from '../schema'
import { RelationAction } from './RelationAction'

export function FindByEmail() {
  const { t } = useTranslation('friends')
  const [email, setEmail] = useState('')
  const search = useUserSearch(email)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SearchInput>({ resolver: zodResolver(searchSchema), defaultValues: { email: '' } })

  const onSubmit = handleSubmit((values) => {
    const next = values.email.toLowerCase()
    // Cùng email thì tìm lại để lấy quan hệ mới nhất
    if (next === email) void search.refetch()
    else setEmail(next)
  })

  return (
    <div className="flex flex-col gap-4">
      <form noValidate onSubmit={onSubmit} className="flex items-start gap-2">
        <div className="grow">
          <FormField id="search-email" label={t('search.label')} error={errors.email?.message} ns="friends">
            <Input
              type="email"
              autoComplete="off"
              placeholder={t('search.placeholder')}
              className="h-11 rounded-[0.875rem]"
              {...fieldAria('search-email', errors.email?.message)}
              {...register('email')}
            />
          </FormField>
        </div>
        <Button type="submit" variant="gradient" className="mt-6 h-11 rounded-[0.875rem]" disabled={search.isFetching}>
          {search.isFetching && <Loader2 className="animate-spin" />}
          {t('search.submit')}
        </Button>
      </form>

      <div aria-live="polite" aria-busy={search.isFetching}>
        {search.isError ? (
          <div role="alert" className="flex flex-col items-start gap-2">
            <p className="text-danger">{errorMessage(search.error)}</p>
            <Button variant="outline" size="sm" onClick={() => void search.refetch()}>
              {t('search.retry')}
            </Button>
          </div>
        ) : search.data === null ? (
          <p className="text-muted-foreground">{t('search.notFound')}</p>
        ) : search.data ? (
          <PersonRow user={search.data.user} actions={<RelationAction result={search.data} />} />
        ) : null}
      </div>
    </div>
  )
}
