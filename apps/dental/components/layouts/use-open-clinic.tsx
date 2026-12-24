'use client'

import { useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { dropClosedLayers } from '@/components/ui/close-on-back'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { storeClinicId, storeOpenedClinic, type OpenedClinic } from '@/contexts/active-clinic'
import { useWorkspace } from '@/contexts/workspace-context'
import { hasUnsavedWork } from '@/hooks/use-unsaved-work'
import { ApiError, sendJson } from '@/lib/api/browser'
import { untilFreeToLeave } from '@/lib/leave-page'

const GIVE_UP_MS = 20_000

/** The same page, unless it shows a record or a step of the clinic they are leaving. */
function pageInTheOther(path: string) {
  const list = path.match(/^(\/patients|\/settings\/calendar)\/./)?.[1]
  return list ?? (path.startsWith('/setup') ? '/' : path)
}

/**
 * The only way to change the clinic from a screen. It asks first if something is not saved, and then the
 * page loads from the start: no screen may keep showing data of the previous clinic. Meanwhile what is
 * underneath cannot be used, because what is saved there would go to the new one.
 */
export function useOpenClinic() {
  const t = useTranslations()
  const { currentClinic, workspaces } = useWorkspace()
  const [asking, setAsking] = useState<OpenedClinic | null>(null)
  const [opening, setOpening] = useState<OpenedClinic | null>(null)

  const open = async (clinic: OpenedClinic) => {
    setAsking(null)
    setOpening(clinic)
    const patience = new AbortController()
    const timer = setTimeout(() => patience.abort(), GIVE_UP_MS)
    try {
      await sendJson('/api/clinics', { body: { clinicId: clinic.id }, signal: patience.signal })
    } catch (error) {
      if (currentClinic) storeClinicId(currentClinic.id)
      setOpening(null)
      const isDenied = error instanceof ApiError && error.status === 403
      toast.error(t(isDenied ? 'settings.places.errors.notAllowed' : 'settings.places.errors.open'))
      return
    } finally {
      clearTimeout(timer)
    }
    storeOpenedClinic(clinic, workspaces.find(({ id }) => id === clinic.workspace_id)?.name)
    await dropClosedLayers()
    await untilFreeToLeave()
    window.location.replace(pageInTheOther(window.location.pathname))
  }

  const openClinic = (clinic: OpenedClinic) => {
    if (opening || clinic.id === currentClinic?.id) return
    if (hasUnsavedWork()) setAsking(clinic)
    else void open(clinic)
  }

  const windows = (
    <>
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(isOpen) => !isOpen && setAsking(null)}
        title={t('navigation.leaveUnsaved.title')}
        description={t('navigation.leaveUnsaved.description')}
        confirmText={t('navigation.leaveUnsaved.confirm')}
        cancelText={t('navigation.leaveUnsaved.keep')}
        variant="warning"
        onConfirm={() => {
          if (asking) void open(asking)
        }}
      />
      <Dialog.Root open={opening !== null}>
        <Dialog.Portal>
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-0 z-[110] flex items-center justify-center gap-3 bg-background/90 p-6 outline-none backdrop-blur-sm animate-in fade-in-0"
          >
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" aria-hidden />
            <Dialog.Title className="min-w-0 break-words font-medium">
              {t('navigation.openingClinic', { name: opening?.name ?? '' })}
            </Dialog.Title>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )

  return { openClinic, opening: opening?.id ?? null, windows }
}
