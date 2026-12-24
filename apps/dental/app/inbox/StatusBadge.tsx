import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import type { ConversationStatus } from './types'

const VARIANT = { bot: 'secondary', pending: 'warning', in_progress: 'success', closed: 'outline' } as const

export function StatusBadge({ status }: { status: ConversationStatus }) {
  const t = useTranslations('inbox.status')
  return (
    <Badge variant={VARIANT[status] ?? 'outline'} className="shrink-0">
      {t(status in VARIANT ? status : 'pending')}
    </Badge>
  )
}
