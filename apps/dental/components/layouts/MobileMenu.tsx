'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useTranslations } from 'next-intl'
import { CloseOnBack } from '@/components/ui/close-on-back'
import { Sidebar, type SidebarSection, type SidebarItem } from './Sidebar'
import { UserMenu, type UserMenuProps } from './UserMenu'

interface MobileMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sections: SidebarSection[]
  footerItems: SidebarItem[]
  user: UserMenuProps['user']
}

/** The side menu of phones and tablets. It is a window: it holds the focus and Escape or Back close it. */
export function MobileMenu({ open, onOpenChange, sections, footerItems, user }: MobileMenuProps) {
  const t = useTranslations('navigation')
  const close = () => onOpenChange(false)

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[55] bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 lg:hidden" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 left-0 z-[56] flex w-64 max-w-[85vw] flex-col border-r bg-card outline-none duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left lg:hidden"
          // Also when the link is the page that is already open
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('a[href]')) close()
          }}
        >
          <CloseOnBack />
          <DialogPrimitive.Title className="sr-only">{t('menu')}</DialogPrimitive.Title>
          <Sidebar
            sections={sections}
            footerItems={footerItems}
            isCollapsed={false}
            onToggleCollapse={close}
            toggleLabel={t('closeMenu')}
            className="min-h-0 flex-1 border-r-0"
            account={<UserMenu user={user} onNavigate={close} />}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
