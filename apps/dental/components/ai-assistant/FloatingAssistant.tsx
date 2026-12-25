'use client'

/** Floating button of the assistant and its two windows, which load the first time they are opened */
import { useEffect, useRef, useState, type ComponentType, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import { FileEdit, Loader2, MessageSquare, Mic, X } from 'lucide-react'
import { toast } from 'sonner'
import { useWorkspace } from '@/contexts/workspace-context'
import { usePermissions } from '@/hooks/use-permissions'
import type { Permission } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import type { LaraClinic } from './types'
import { useReadingDown } from './use-reading-down'

type Mode = 'entry' | 'query'

type AssistantWindow = ComponentType<{
  open: boolean
  clinic: LaraClinic
  can: (permission: Permission) => boolean
  onClose: () => void
  returnFocus: RefObject<HTMLElement>
}>

/** Imported by hand: a component that fails to load without internet would take the whole app down */
const WINDOWS: Record<Mode, () => Promise<AssistantWindow>> = {
  entry: () => import('./EntryMode/EntryAssistant').then((module) => module.EntryAssistant),
  query: () => import('./QueryMode/QueryAssistant').then((module) => module.QueryAssistant),
}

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
  const [loading, setLoading] = useState(false)
  const isReadingDown = useReadingDown()
  /** The ones already loaded. They stay mounted, so closing them loses nothing */
  const [windows, setWindows] = useState<Partial<Record<Mode, AssistantWindow>>>({})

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

  const toggle = () => {
    if (loading) return
    // They start to arrive while the person chooses
    if (!expanded) modes.forEach(({ id }) => WINDOWS[id]().catch(() => {}))
    setExpanded(!expanded)
  }

  const open = async (next: Mode) => {
    setExpanded(false)
    button.current?.focus()
    if (!windows[next]) {
      setLoading(true)
      try {
        const loaded = await WINDOWS[next]()
        setWindows((list) => ({ ...list, [next]: loaded }))
      } catch (error) {
        console.error('[Lara] The window could not be loaded:', error)
        toast.error(t('fab.loadError'))
        return
      } finally {
        setLoading(false)
      }
    }
    setMode(next)
  }

  const { entry: EntryAssistant, query: QueryAssistant } = windows
  const shared = { clinic, can, onClose: () => setMode(null), returnFocus: button }

  return (
    <>
      <div
        ref={menu}
        className={cn(
          'no-print pointer-events-none fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-4 z-50 flex flex-col items-end gap-3 transition-transform duration-200 motion-reduce:transition-none sm:right-6',
          // On a phone it covers the amounts, which are on the right. Focus brings it back for the keyboard
          isReadingDown && !expanded && !loading && 'max-sm:translate-y-[calc(100%+3rem)] max-sm:focus-within:translate-y-0'
        )}
      >
        {expanded && (
          <div id="lara-menu" className="pointer-events-auto flex flex-col items-end gap-2 animate-in fade-in-0 slide-in-from-bottom-2 duration-200">
            {modes.map(({ id, icon: Icon, color }) => (
              <button
                key={id}
                type="button"
                onClick={() => void open(id)}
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
          onClick={toggle}
          aria-busy={loading}
          className={cn(
            'pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition-all hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
            expanded ? 'bg-destructive hover:bg-destructive/90' : 'bg-primary hover:bg-primary/90'
          )}
          aria-label={t(expanded ? 'fab.close' : 'fab.tooltip')}
          aria-expanded={expanded}
          aria-controls="lara-menu"
          data-testid="lara-fab"
        >
          {loading ? <Loader2 className="h-6 w-6 animate-spin" /> : expanded ? <X className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
        </button>
      </div>

      {EntryAssistant && <EntryAssistant open={mode === 'entry'} {...shared} />}
      {QueryAssistant && <QueryAssistant open={mode === 'query'} {...shared} />}
    </>
  )
}
