'use client'

/** Window of the assistant: the whole screen on phones, centered on larger ones, always above the keyboard. */
import { useRef, type ReactNode, type RefObject } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { CloseOnBack } from '@/components/ui/close-on-back'
import { cn } from '@/lib/utils'
import { useVisibleArea } from './use-visible-area'

interface AssistantDialogProps {
  open: boolean
  onClose: () => void
  /** Name of the window for screen readers. The content may show its own title */
  label: string
  testId: string
  /** Where to start writing. Phones skip it, because the keyboard would cover the rest */
  initialFocus?: RefObject<HTMLElement>
  /** Where the focus goes back to */
  returnFocus?: RefObject<HTMLElement>
  className?: string
  children: ReactNode
}

export function AssistantDialog({
  open,
  onClose,
  label,
  testId,
  initialFocus,
  returnFocus,
  className,
  children,
}: AssistantDialogProps) {
  const { style, compact } = useVisibleArea()
  const panel = useRef<HTMLDivElement>(null)

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-background sm:bg-black/50 sm:backdrop-blur-sm" />
        <Dialog.Content
          ref={panel}
          tabIndex={-1}
          aria-describedby={undefined}
          data-testid={testId}
          data-compact={compact}
          style={style}
          className={cn(
            'group/lara fixed inset-x-0 top-[var(--area-top)] z-[100] mx-auto flex h-[var(--area-height)] w-full overflow-hidden bg-background shadow-2xl outline-none',
            'animate-in fade-in-0 slide-in-from-bottom-4 duration-200',
            !compact &&
              'sm:top-[calc(var(--area-top)+var(--area-height)*0.05)] sm:h-[calc(var(--area-height)*0.9)] sm:w-[calc(100%-2rem)] sm:rounded-2xl sm:border',
            className
          )}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            const typing = window.matchMedia('(pointer: fine)').matches ? initialFocus?.current : null
            ;(typing ?? panel.current)?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            returnFocus?.current?.focus()
          }}
        >
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          <CloseOnBack />
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Square button of the window's header, big enough for a finger */
export const iconButton =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-background/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50'
