'use client'

import { MoreHorizontal, Eye, Edit, Trash2, Copy, Archive, Download, Undo2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { useTranslations } from 'next-intl'

export interface ActionItem {
  label: string
  icon?: React.ReactNode
  onClick: () => void
  variant?: 'default' | 'destructive'
  separator?: boolean
}

interface ActionDropdownProps {
  actions: ActionItem[]
  align?: 'start' | 'center' | 'end'
  triggerSize?: 'sm' | 'default' | 'lg'
  triggerLabel?: string
}

export function ActionDropdown({ 
  actions, 
  align = 'end',
  triggerSize = 'sm',
  triggerLabel
}: ActionDropdownProps) {
  const t = useTranslations('common')

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button 
          variant="ghost" 
          size={triggerSize}
          className="w-8 h-8 p-0 shrink-0"
          aria-label={triggerLabel || t('actions')}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-48 sm:w-56">
        {actions.map((action, index) => (
          <div key={index}>
            {action.separator && index > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem
              // Usar onSelect y ejecutar tras cerrar el menú para evitar
              // conflictos de eventos con modales Radix
              onSelect={() => setTimeout(() => action.onClick(), 50)}
              className={action.variant === 'destructive' ? 'text-destructive focus:text-destructive' : ''}
            >
              {action.icon && <span className="mr-2">{action.icon}</span>}
              <span>{action.label}</span>
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// Preset action creators for common operations
export const createViewAction = (onClick: () => void, label: string): ActionItem => ({
  label,
  icon: <Eye className="h-4 w-4" />,
  onClick
})

export const createEditAction = (onClick: () => void, label: string): ActionItem => ({
  label,
  icon: <Edit className="h-4 w-4" />,
  onClick
})

export const createDeleteAction = (onClick: () => void, label: string): ActionItem => ({
  label,
  icon: <Trash2 className="h-4 w-4" />,
  onClick,
  variant: 'destructive',
  separator: true
})

export const createDuplicateAction = (onClick: () => void, label: string): ActionItem => ({
  label,
  icon: <Copy className="h-4 w-4" />,
  onClick
})

export const createArchiveAction = (onClick: () => void, label: string): ActionItem => ({
  label,
  icon: <Archive className="h-4 w-4" />,
  onClick
})

export const createDownloadAction = (onClick: () => void, label: string): ActionItem => ({
  label,
  icon: <Download className="h-4 w-4" />,
  onClick
})

export const createRefundAction = (onClick: () => void, label: string): ActionItem => ({
  label,
  icon: <Undo2 className="h-4 w-4" />,
  onClick,
  variant: 'destructive',
  separator: true
})
