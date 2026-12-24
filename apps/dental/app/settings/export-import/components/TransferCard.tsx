import type { LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface TransferCardProps {
  icon: LucideIcon
  /** Gradient of the square behind the icon. */
  tone: string
  title: string
  description: string
  children: React.ReactNode
}

export function TransferCard({ icon: Icon, tone, title, description, children }: TransferCardProps) {
  return (
    <Card className="space-y-6 p-4 sm:p-6">
      <div className="flex items-start gap-4">
        <div className={cn('rounded-lg bg-gradient-to-r p-3', tone)}>
          <Icon className="h-6 w-6 text-white" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="mb-1 text-lg font-medium text-foreground">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </div>
      {children}
    </Card>
  )
}
