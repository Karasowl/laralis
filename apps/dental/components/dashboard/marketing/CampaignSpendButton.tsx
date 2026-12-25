'use client'

import { Button, type ButtonProps } from '@/components/ui/button'
import { useAccess } from '@/components/pricing/use-access'
import { cn } from '@/lib/utils'
import { TOUCH_BUTTON } from '../panel/touch'

/** Opens the window that links the advertising to its campaigns. Only for who may correct an expense. */
export function CampaignSpendButton({ className, ...button }: ButtonProps) {
  const { loading, allowed } = useAccess()
  if (loading || !allowed('expenses.view') || !allowed('expenses.edit')) return null
  return <Button type="button" variant="outline" size="sm" className={cn(TOUCH_BUTTON, 'shrink-0', className)} {...button} />
}
