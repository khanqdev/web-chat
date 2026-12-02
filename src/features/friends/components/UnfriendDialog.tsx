import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'

export function UnfriendDialog({
  name,
  onConfirm,
  onCancel,
}: {
  /** Có tên thì dialog mở */
  name: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation('friends')
  const { t: tc } = useTranslation('common')
  return (
    <AlertDialog open={name !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('friends.unfriendTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('friends.unfriendBody', { name })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tc('cancel')}</AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button variant="gradient" onClick={onConfirm}>
              {t('friends.unfriend')}
            </Button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
