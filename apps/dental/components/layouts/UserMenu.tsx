'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { 
  User, 
  Settings, 
  LogOut, 
  HelpCircle,
  CreditCard,
  Building,
  ChevronDown
} from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'

export interface UserMenuProps {
  user?: {
    name?: string
    email?: string
    avatar?: string
  }
  showLabel?: boolean
  /** Called when an option takes the person to another page. */
  onNavigate?: () => void
}

export function UserMenu({ user, showLabel = true, onNavigate }: UserMenuProps) {
  const t = useTranslations()
  const router = useRouter()
  const { logout } = useAuth()
  const [open, setOpen] = useState(false)

  const initials = user?.name
    ?.split(' ')
    .map(n => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'U'

  const goTo = (href: string) => () => {
    onNavigate?.()
    router.push(href)
  }

  const menuItems = [
    {
      icon: User,
      label: t('navigation.profile'),
      onClick: goTo('/profile')
    },
    {
      icon: Building,
      label: t('navigation.workspaces'),
      onClick: goTo('/settings/workspaces')
    },
    {
      icon: CreditCard,
      label: t('navigation.billing'),
      onClick: goTo('/billing')
    },
    {
      icon: Settings,
      label: t('navigation.settings'),
      onClick: goTo('/settings')
    },
    {
      icon: HelpCircle,
      label: t('navigation.help'),
      onClick: goTo('/help')
    }
  ]

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button 
          variant="ghost" 
          className="flex h-auto max-w-full items-center gap-2 p-2"
          aria-label={showLabel ? undefined : t('navigation.account')}
        >
          <Avatar className="h-8 w-8">
            <AvatarImage src={user?.avatar} alt={user?.name} />
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
          
          {showLabel && (
            <>
              <div className="flex min-w-0 max-w-[14rem] flex-col items-start">
                <span className="max-w-full truncate text-sm font-medium">{user?.name || t('navigation.profile')}</span>
                <span className="max-w-full truncate text-xs font-normal text-muted-foreground">{user?.email}</span>
              </div>
              <ChevronDown className="h-4 w-4 ml-2 flex-shrink-0 opacity-50" />
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      
      <DropdownMenuContent align="end" className="w-56" collisionPadding={16}>
        <DropdownMenuLabel>
          <div className="flex flex-col space-y-1">
            <p className="truncate text-sm font-medium">{user?.name || t('navigation.profile')}</p>
            <p className="truncate text-xs font-normal text-muted-foreground">{user?.email}</p>
          </div>
        </DropdownMenuLabel>
        
        <DropdownMenuSeparator />
        
        {menuItems.map((item, index) => {
          const Icon = item.icon
          return (
            <DropdownMenuItem
              key={index}
              onClick={item.onClick}
              className="cursor-pointer"
            >
              <Icon className="mr-2 h-4 w-4" />
              <span>{item.label}</span>
            </DropdownMenuItem>
          )
        })}
        
        <DropdownMenuSeparator />
        
        <DropdownMenuItem
          onClick={logout}
          className="cursor-pointer text-destructive focus:text-destructive"
        >
          <LogOut className="mr-2 h-4 w-4" />
          <span>{t('logout')}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
