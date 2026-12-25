import { Suspense } from 'react'
import { AppLayout } from '@/components/layouts/AppLayout'
import InboxClient from './InboxClient'

export default function InboxPage() {
  return (
    <AppLayout>
      <Suspense>
        <InboxClient />
      </Suspense>
    </AppLayout>
  )
}
