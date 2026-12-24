'use client'

import { useState, type ReactNode } from 'react'
import { TabsContent } from '@/components/ui/tabs'

interface PanelTabProps {
  value: string
  active: boolean
  /** Clinic and period of the content. Null while they are not known. */
  dataKey: string | null
  skeleton: ReactNode
  children: ReactNode
}

/**
 * A closed tab asks for nothing. Once opened it stays in memory, so going back
 * to it is instant, until the clinic or the period changes.
 */
export function PanelTab({ value, active, dataKey, skeleton, children }: PanelTabProps) {
  const [openedKey, setOpenedKey] = useState<string | null>(null)
  if (active && dataKey !== null && openedKey !== dataKey) setOpenedKey(dataKey)
  const isOpen = dataKey !== null && openedKey === dataKey

  return (
    <TabsContent value={value} forceMount className="mt-0 space-y-6 data-[state=inactive]:hidden">
      {isOpen ? children : active ? skeleton : null}
    </TabsContent>
  )
}
