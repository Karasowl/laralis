'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { CodeForm } from './CodeForm'
import { RecoveryCodes } from './RecoveryCodes'
import { TwoStepSetup, type Setup } from './TwoStepSetup'

const URL_BASE = '/api/settings/security/mfa'

interface Status {
  enabled: boolean
  recoveryCodesLeft: number
}

async function call(path: string, method: string, body?: object) {
  const response = await fetch(`${URL_BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null)
  const answer = (await response?.json().catch(() => null)) ?? {}
  return { ok: Boolean(response?.ok), code: answer.code as string | undefined, data: answer.data }
}

/** Codes from an app on the phone, and the spare ones for when the phone is lost. */
export function TwoStepCard() {
  const t = useTranslations('settings.security.twoStep')
  const [status, setStatus] = useState<Status | 'failed' | null>(null)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { ok, data } = await call('', 'GET')
    setStatus(ok ? data : 'failed')
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const start = async () => {
    setBusy(true)
    const { ok, code, data } = await call('/setup', 'POST')
    if (ok) setSetup(data)
    else toast.error(t(code === 'NOT_CONFIGURED' ? 'errors.notConfigured' : 'errors.failed'))
    setBusy(false)
  }

  const cancelSetup = async () => {
    setSetup(null)
    await call('/setup', 'DELETE')
  }

  /** Returns what to show next to the code, or null when it was right. */
  const sendCode = async (path: string, code: string, success: string) => {
    const answer = await call(path, 'POST', { code })
    if (!answer.ok) return t(answer.code === 'INVALID_CODE' ? 'errors.wrongCode' : 'errors.failed')
    setRecoveryCodes(answer.data.recoveryCodes)
    setSetup(null)
    toast.success(success)
    await load()
    return null
  }

  const disable = async () => {
    const { ok } = await call('', 'DELETE')
    if (ok) {
      toast.success(t('disabled'))
      setRecoveryCodes(null)
      await load()
    } else toast.error(t('errors.failed'))
    setAsking(false)
  }

  const known = status && status !== 'failed' ? status : null

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1.5">
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('subtitle')}</CardDescription>
        </div>
        {known && (
          <Badge variant={known.enabled ? 'default' : 'secondary'} className="shrink-0 self-start">
            {t(known.enabled ? 'on' : 'off')}
          </Badge>
        )}
      </CardHeader>
      <CardContent className="space-y-6">
        {!status && <Skeleton className="h-28 w-full" />}
        {status === 'failed' && (
          <div className="space-y-3 text-sm">
            <p role="alert">{t('errors.load')}</p>
            <Button variant="outline" onClick={load}>
              {t('retry')}
            </Button>
          </div>
        )}

        {setup && (
          <TwoStepSetup setup={setup} onCode={(code) => sendCode('/confirm', code, t('enabled'))} onCancel={cancelSetup} />
        )}

        {known && !known.enabled && !setup && (
          <div className="flex flex-col items-center rounded-lg border border-dashed p-6 text-center">
            <Smartphone className="mb-4 h-10 w-10 text-muted-foreground" aria-hidden />
            <p className="max-w-prose text-sm text-muted-foreground">{t('explanation')}</p>
            <Button onClick={start} disabled={busy} className="mt-4">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <span>{t('enable')}</span>
            </Button>
          </div>
        )}

        {recoveryCodes && <RecoveryCodes codes={recoveryCodes} />}

        {known?.enabled && !setup && (
          <>
            <p className="text-sm text-muted-foreground">{t('codesLeft', { count: known.recoveryCodesLeft })}</p>
            <CodeForm
              id="recovery-code"
              label={t('newCodesLabel')}
              action={t('newCodes')}
              onCode={(code) => sendCode('/recovery', code, t('codesReplaced'))}
            />
            <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row">
              <Button variant="outline" onClick={start} disabled={busy}>
                {t('changePhone')}
              </Button>
              <Button variant="outline" onClick={() => setAsking(true)} className="text-destructive">
                {t('disable')}
              </Button>
            </div>
          </>
        )}
      </CardContent>
      <DangerConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('disableTitle')}
        confirmText={t('disable')}
        onConfirm={disable}
      >
        <p>{t('disableText')}</p>
      </DangerConfirmDialog>
    </Card>
  )
}
