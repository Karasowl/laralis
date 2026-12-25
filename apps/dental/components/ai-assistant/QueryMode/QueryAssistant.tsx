'use client'

/**
 * Window to ask Lara. It stays mounted while it is closed, so an answer that is on its way is there
 * when the person opens it again.
 */
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import { mutate } from 'swr'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'
import type { Permission } from '@/lib/permissions'
import { AssistantDialog } from '../AssistantDialog'
import type { LaraClinic } from '../types'
import { useVisibleArea } from '../use-visible-area'
import { ChatComposer } from './ChatComposer'
import { ChatHeader, useTokenUsage } from './ChatHeader'
import { ChatHistoryList } from './ChatHistoryList'
import { ChatMessages, Notice } from './ChatMessages'
import { useAnswerMode } from './use-answer-mode'
import { useClinicExport } from './use-clinic-export'
import { useLaraChat } from './use-lara-chat'
import { useSessionTitle } from './use-session-title'

interface QueryAssistantProps {
  open: boolean
  onClose: () => void
  clinic: LaraClinic
  can: (permission: Permission) => boolean
  returnFocus: RefObject<HTMLElement>
}

const SIDEBAR_KEY = 'lara-sidebar-collapsed'

/** React 18 only writes this attribute when it is a text, and its types only know the boolean of React 19 */
const INERT = '' as unknown as boolean

/** What each example needs, so nobody gets a suggestion that ends in "you do not have permission" */
const EXAMPLES: Array<[key: string, permission: Permission]> = [
  ['example1', 'financial_reports.view'],
  ['example2', 'treatments.view'],
  ['example3', 'supplies.view'],
  ['example4', 'financial_reports.view'],
  ['example5', 'financial_reports.view'],
]

/** The page behind shows the new values */
const refreshScreens = () => void mutate(() => true)

export function QueryAssistant({ open, onClose, clinic, can, returnFocus }: QueryAssistantProps) {
  const t = useTranslations('aiAssistant.query')
  const sessionTitle = useSessionTitle()
  const input = useRef<HTMLInputElement>(null)
  const { short } = useVisibleArea()
  const hasSidebar = useMediaQuery('(min-width: 1024px)')
  const [mode, setMode] = useAnswerMode()
  const chat = useLaraChat(clinic.id, mode, refreshScreens)
  const usage = useTokenUsage(chat.messages, mode)
  const { exporting, exportFailed, exportClinic } = useClinicExport(clinic)
  const [draft, setDraft] = useState('')
  useUnsavedWork(draft.trim() !== '')
  const [voiceProblem, setVoiceProblem] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== 'true')

  const toggleSidebar = () => {
    localStorage.setItem(SIDEBAR_KEY, String(sidebarOpen))
    setSidebarOpen(!sidebarOpen)
  }

  const send = () => {
    if (chat.ask(draft)) setDraft('')
  }

  // The buttons of the card go away with it, and the focus must not be lost with them
  const cards = chat.messages.filter(({ card }) => card).length
  useLayoutEffect(() => {
    if (document.activeElement === document.body && window.matchMedia('(pointer: fine)').matches) input.current?.focus()
  }, [cards])

  const drawer = historyOpen && !hasSidebar
  const history = (
    <ChatHistoryList
      sessions={chat.sessions}
      failed={chat.sessionsFailed}
      currentSessionId={chat.sessionId}
      onSelect={(id) => {
        void chat.open(id)
        setHistoryOpen(false)
      }}
      onNew={() => {
        chat.startNew()
        setHistoryOpen(false)
      }}
      onRename={chat.rename}
      onDelete={chat.remove}
      onReload={chat.loadSessions}
      onClose={hasSidebar ? undefined : () => setHistoryOpen(false)}
    />
  )

  return (
    <AssistantDialog
      open={open}
      onClose={() => (drawer ? setHistoryOpen(false) : onClose())}
      label={t('title')}
      testId="lara-query-assistant"
      initialFocus={input}
      returnFocus={returnFocus}
      className="sm:max-w-5xl"
    >
      {drawer && <div className="absolute inset-0 z-50 bg-background">{history}</div>}
      {hasSidebar && sidebarOpen && <div className="w-[280px] shrink-0 border-r bg-muted/30">{history}</div>}

      <div className="flex min-w-0 flex-1 flex-col" inert={drawer ? INERT : undefined}>
        <ChatHeader
          title={sessionTitle(chat.title)}
          usage={usage}
          model={mode}
          onModelChange={setMode}
          busy={chat.busy}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={toggleSidebar}
          onOpenHistory={() => setHistoryOpen(true)}
          onNew={() => {
            chat.startNew()
            input.current?.focus()
          }}
          onExport={can('export_import.export') ? exportClinic : undefined}
          exporting={exporting}
          onClose={onClose}
        />
        {exportFailed && (
          <div className="px-4 pt-3">
            <Notice text={t('exportError')} action={t('retry')} onAction={exportClinic} />
          </div>
        )}
        <ChatMessages
          chat={chat}
          clinic={clinic}
          examples={EXAMPLES.filter(([, permission]) => can(permission)).map(([key]) => t(key))}
          mode={t(mode === 'kimi-k2-thinking' ? 'modelDeep' : 'modelFast')}
          onConfirm={chat.confirmCard}
          onReject={chat.rejectCard}
        />
        <ChatComposer
          ref={input}
          value={draft}
          onChange={setDraft}
          onSend={send}
          onStop={chat.stop}
          onTranscript={(text) => {
            // Something was asked in the meantime: what they said waits where they write
            if (!chat.ask(text)) setDraft(text)
          }}
          busy={chat.busy}
          full={!usage.canSendMessage}
          compact={short}
          voiceProblem={voiceProblem}
          onVoiceProblem={setVoiceProblem}
        />
      </div>
    </AssistantDialog>
  )
}
