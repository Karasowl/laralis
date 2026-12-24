'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Edit, MoreHorizontal, Trash2 } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export const memberName = (member: { full_name: string | null; email: string }) =>
  member.full_name || member.email.split('@')[0]

interface MemberRowProps {
  member: { full_name: string | null; email: string; avatar_url: string | null }
  badge: ReactNode
  children?: ReactNode
  /** Each action appears only when the person may do it. */
  onEdit?: () => void
  onRemove?: () => void
  removeLabel: string
}

export function MemberRow({ member, badge, children, onEdit, onRemove, removeLabel }: MemberRowProps) {
  const t = useTranslations('team')
  const name = memberName(member)

  return (
    <li className="flex items-start gap-3 rounded-lg p-3 transition-colors hover:bg-muted/50 sm:items-center sm:gap-4">
      <Avatar className="h-10 w-10 shrink-0">
        <AvatarImage src={member.avatar_url || undefined} alt="" />
        <AvatarFallback>{name.substring(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>

      <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium">{name}</p>
          <p className="break-all text-sm text-muted-foreground">{member.email}</p>
          {children}
        </div>
        <div className="shrink-0">{badge}</div>
      </div>

      {(onEdit || onRemove) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="shrink-0" aria-label={t('actions.optionsFor', { name })}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {onEdit && (
              <DropdownMenuItem onClick={onEdit} className="min-h-11">
                <Edit className="mr-2 h-4 w-4" />
                {t('actions.editPermissions')}
              </DropdownMenuItem>
            )}
            {onEdit && onRemove && <DropdownMenuSeparator />}
            {onRemove && (
              <DropdownMenuItem onClick={onRemove} className="min-h-11 text-destructive">
                <Trash2 className="mr-2 h-4 w-4" />
                {removeLabel}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  )
}
