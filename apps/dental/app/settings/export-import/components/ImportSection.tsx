'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { FileUp, Loader2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FileSummary, type FileContent } from './FileSummary'
import { Notice } from './Notice'
import { TransferCard } from './TransferCard'

const PROBLEMS = ['NOT_A_BACKUP', 'NEWER_VERSION', 'DAMAGED', 'NO_CLINICS', 'TOO_LARGE']

type State =
  | { step: 'choose'; error?: string }
  | { step: 'reading' }
  | { step: 'ready' | 'importing'; bundle: unknown; content: FileContent; error?: string }
  | { step: 'done'; workspaceId: string; clinicId: string; error?: string }

class TransferError extends Error {}

/** Creates a workspace from a file, after showing what it has. */
export function ImportSection() {
  const t = useTranslations('export')
  const [state, setState] = useState<State>({ step: 'choose' })
  const [dragging, setDragging] = useState(false)

  const send = async (url: string, body: unknown, fallback: string) => {
    let response: Response
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    } catch {
      throw new TransferError(fallback)
    }
    const answer = await response.json().catch(() => ({}))
    const problem = answer.problem ?? answer.code ?? (response.status === 413 ? 'TOO_LARGE' : undefined)
    if (PROBLEMS.includes(problem)) throw new TransferError(t(`problems.${problem}`))
    if (!response.ok) throw new TransferError(response.status === 403 ? t('errors.importNotAllowed') : fallback)
    return answer
  }

  const read = async (file: File | undefined) => {
    if (!file) return
    setState({ step: 'reading' })
    try {
      const bundle = await file.text().then(JSON.parse).catch(() => null)
      const { bundleInfo } = await send('/api/export/validate', bundle, t('errors.readFailed'))
      setState({ step: 'ready', bundle, content: bundleInfo })
    } catch (error) {
      setState({ step: 'choose', error: (error as TransferError).message })
    }
  }

  const importFile = async () => {
    if (state.step !== 'ready') return
    setState({ ...state, step: 'importing', error: undefined })
    try {
      const { workspaceId, clinicIds } = await send('/api/export/import', { bundle: state.bundle }, t('errors.importFailed'))
      setState({ step: 'done', workspaceId, clinicId: clinicIds[0] })
    } catch (error) {
      setState({ ...state, step: 'ready', error: (error as TransferError).message })
    }
  }

  const openImported = async () => {
    if (state.step !== 'done') return
    try {
      await send('/api/clinics', { clinicId: state.clinicId }, t('errors.openFailed'))
    } catch (error) {
      setState({ ...state, error: (error as TransferError).message })
      return
    }
    localStorage.setItem('selectedWorkspaceId', state.workspaceId)
    localStorage.setItem('selectedClinicId', state.clinicId)
    window.location.href = '/'
  }

  const importing = state.step === 'importing'

  return (
    <div className="space-y-6">
      {(state.step === 'choose' || state.step === 'reading') && (
        <TransferCard
          icon={Upload}
          tone="from-purple-500 to-purple-600"
          title={t('import.title')}
          description={t('import.description')}
        >
          <label
            className={`flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed p-8 text-center transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-primary sm:p-12 ${dragging ? 'border-primary bg-primary/5' : 'border-border'}`}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              void read(event.dataTransfer.files[0])
            }}
          >
            {state.step === 'reading' ? (
              <Loader2 className="mb-4 h-12 w-12 animate-spin text-primary" aria-hidden />
            ) : (
              <FileUp className="mb-4 h-12 w-12 text-muted-foreground" aria-hidden />
            )}
            <span className="text-sm font-medium" aria-live="polite">
              {t(state.step === 'reading' ? 'import.reading' : 'import.choose')}
            </span>
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              disabled={state.step === 'reading'}
              onChange={(event) => {
                void read(event.target.files?.[0])
                // So the same file can be chosen again after fixing it.
                event.target.value = ''
              }}
            />
          </label>
          {state.step === 'choose' && state.error && <Notice kind="error" title={state.error} />}
        </TransferCard>
      )}

      {(state.step === 'ready' || importing) && (
        <>
          <FileSummary {...state.content} />
          {state.error && (
            <Notice kind="error" title={state.error}>
              <p>{t('errors.nothingChanged')}</p>
            </Notice>
          )}
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button onClick={importFile} disabled={importing} size="lg">
              {importing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Upload className="mr-2 h-4 w-4" aria-hidden />
              )}
              <span>{t(importing ? 'import.importing' : 'import.confirm')}</span>
            </Button>
            <Button onClick={() => setState({ step: 'choose' })} variant="outline" size="lg" disabled={importing}>
              {t('import.chooseAnother')}
            </Button>
          </div>
        </>
      )}

      {state.step === 'done' && (
        <Notice kind="success" title={t('import.done')}>
          <p>{t('import.doneNext')}</p>
          <Button onClick={openImported} variant="outline">
            {t('import.open')}
          </Button>
          {state.error && <p>{state.error}</p>}
        </Notice>
      )}
    </div>
  )
}
