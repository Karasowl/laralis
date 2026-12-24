'use client'

/** Floating button of the assistant and its two windows, which load the first time they are opened */
import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useTranslations } from 'next-intl'
import { FileEdit, Loader2, MessageSquare, Mic, X } from 'lucide-react'
import { useWorkspace } from '@/contexts/workspace-context'
import { usePermissions } from '@/hooks/use-permissions'
import { cn } from '@/lib/utils'
import type { LaraClinic } from './types'

const Loading = () => (
  <div role="status" className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80">
    <Loader2 className="h-8 w-8 animate-spin text-primary" />
  </div>
)

const EntryAssistant = dynamic(() => import('./EntryMode/EntryAssistant').then((module) => module.EntryAssistant), {
  ssr: false,
  loading: Loading,
})
const QueryAssistant = dynamic(() => import('./QueryMode/QueryAssistant').then((module) => module.QueryAssistant), {
  ssr: false,
  loading: Loading,
})

type Mode = 'entry' | 'query'

export function FloatingAssistant() {
  const { currentClinic } = useWorkspace()
  // The workspace stores the clinic for the server after its children update. One render later,
  // the permissions that Lara asks for are those of the new clinic
  const [clinic, setClinic] = useState<LaraClinic | null>(null)
  useEffect(() => setClinic(currentClinic), [currentClinic])

  // Pages without a session have no clinic. Another clinic starts from scratch
  return clinic ? <Launcher key={clinic.id} clinic={clinic} /> : null
}

function Launcher({ clinic }: { clinic: LaraClinic }) {
  const t = useTranslations('aiAssistant')
  const { can } = usePermissions()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [mode, setMode] = useState<Mode | null>(null)
  const [opened, setOpened] = useState<Mode[]>([])

  const modes = [
    { id: 'entry' as const, allowed: can('lara.use_entry_mode'), icon: FileEdit, color: 'bg-primary text-primary-foreground hover:bg-primary/90' },
    { id: 'query' as const, allowed: can('lara.use_query_mode'), icon: MessageSquare, color: 'bg-secondary text-secondary-foreground hover:bg-secondary/90' },
  ].filter(({ allowed }) => allowed)

  // A tap anywhere else, or Escape, closes the menu
  useEffect(() => {
    if (!expanded) return
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !menu.current?.contains(event.target as Node)) {
        setExpanded(false)
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [expanded])

  if (modes.length === 0) return null

  const open = (next: Mode) => {
    setOpened((list) => (list.includes(next) ? list : [...list, next]))
    setMode(next)
    setExpanded(false)
  }
  const shared = { clinic, can, onClose: () => setMode(null), returnFocus: button }

  return (
    <>
      <div
        ref={menu}
        className="pointer-events-none fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-4 z-50 flex flex-col items-end gap-3 sm:right-6"
      >
        {expanded && (
          <div id="lara-menu" className="pointer-events-auto flex flex-col items-end gap-2 animate-in fade-in-0 slide-in-from-bottom-2 duration-200">
            {modes.map(({ id, icon: Icon, color }) => (
              <button
                key={id}
                type="button"
                onClick={() => open(id)}
                className={cn(
                  'flex items-center gap-3 rounded-full px-4 py-3 shadow-lg transition-all hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
                  color
                )}
                data-testid={`lara-${id}-mode`}
              >
                <Icon className="h-5 w-5" />
                <span className="font-medium">{t(`fab.${id}`)}</span>
              </button>
            ))}
          </div>
        )}

        <button
          ref={button}
          type="button"
          onClick={() => setExpanded(!expanded)}
          className={cn(
            'pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition-all hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
            expanded ? 'bg-destructive hover:bg-destructive/90' : 'bg-primary hover:bg-primary/90'
          )}
          aria-label={t(expanded ? 'fab.close' : 'fab.tooltip')}
          aria-expanded={expanded}
          aria-controls="lara-menu"
          data-testid="lara-fab"
        >
          {expanded ? <X className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
        </button>
      </div>

      {opened.includes('entry') && <EntryAssistant open={mode === 'entry'} {...shared} />}
      {opened.includes('query') && <QueryAssistant open={mode === 'query'} {...shared} />}
    </>
  )
}
