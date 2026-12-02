import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams } from 'react-router'

import { GlassPanel } from '@/components/common/GlassPanel'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { useIncomingRequestCount } from '../api'
import { FindByEmail } from '../components/FindByEmail'
import { FriendList } from '../components/FriendList'
import { RequestList } from '../components/RequestList'

const TABS = ['friends', 'requests', 'add'] as const

export function ContactsPage() {
  const { t } = useTranslation('friends')
  const navigate = useNavigate()
  const { tab = 'friends' } = useParams()
  const incoming = useIncomingRequestCount()

  if (!(TABS as readonly string[]).includes(tab)) return <Navigate to="/contacts/friends" replace />

  return (
    <GlassPanel className="mx-auto w-full max-w-140 p-4 md:p-6">
      <Tabs value={tab} onValueChange={(next) => void navigate(`/contacts/${next}`)}>
        <TabsList className="w-full">
          <TabsTrigger value="friends">{t('tabs.friends')}</TabsTrigger>
          <TabsTrigger value="requests">
            {t('tabs.requests')}
            {incoming > 0 && (
              <span className="ml-1.5 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
                {incoming > 99 ? '99+' : incoming}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="add">{t('tabs.add')}</TabsTrigger>
        </TabsList>
        <TabsContent value="friends" className="mt-4">
          <FriendList onAdd={() => void navigate('/contacts/add')} />
        </TabsContent>
        <TabsContent value="requests" className="mt-4">
          <RequestList />
        </TabsContent>
        <TabsContent value="add" className="mt-4">
          <FindByEmail />
        </TabsContent>
      </Tabs>
    </GlassPanel>
  )
}
