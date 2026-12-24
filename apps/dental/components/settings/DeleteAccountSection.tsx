'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const URL = '/api/auth/delete-account'

interface OwnWorkspace {
  id: string
  name: string
  clinics: number
  patients: number
  teammates: number
}

/** Deletes the person with every workspace of theirs, once they see what they lose. */
export function DeleteAccountSection() {
  const t = useTranslations('settings.removeAccount')
  const [workspaces, setWorkspaces] = useState<OwnWorkspace[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  const open = async () => {
    setLoading(true)
    const response = await fetch(URL).catch(() => null)
    if (response?.ok) setWorkspaces((await response.json()).workspaces)
    else toast.error(t('errors.load'))
    setLoading(false)
  }

  const close = () => {
    setWorkspaces(null)
    setPassword('')
    setError(null)
  }

  const remove = async () => {
    setError(null)
    if (!password) {
      setError(t('errors.required'))
      return
    }
    const response = await fetch(URL, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }).catch(() => null)
    if (response?.ok) {
      // Nothing of this account may stay in the browser.
      localStorage.clear()
      window.location.href = '/auth/login'
      return
    }
    const { code } = (await response?.json().catch(() => null)) ?? {}
    if (code === 'WRONG_PASSWORD') setError(t('errors.wrong'))
    else setError(t(code === 'TOO_MANY_ATTEMPTS' ? 'errors.tooMany' : 'errors.failed'))
  }

  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <CardTitle className="text-base text-destructive">{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button variant="destructive" onClick={open} disabled={loading} className="w-full sm:w-auto">
          <Trash2 className="mr-2 h-4 w-4" aria-hidden />
          {t('action')}
        </Button>
      </CardContent>

      <DangerConfirmDialog
        open={workspaces !== null}
        onOpenChange={(next) => !next && close()}
        title={t('confirmTitle')}
        confirmText={t('confirm')}
        onConfirm={remove}
      >
        {workspaces?.length ? <p>{t('loses')}</p> : <p>{t('losesNothing')}</p>}
        <ul className="list-disc space-y-1 pl-5">
          {workspaces?.map((workspace) => (
            <li key={workspace.id}>
              <span className="font-medium text-foreground">{workspace.name}</span>
              {': '}
              {t('contents', { clinics: workspace.clinics, patients: workspace.patients })}
              {workspace.teammates > 0 && <span>{` ${t('teammates', { count: workspace.teammates })}`}</span>}
            </li>
          ))}
        </ul>
        <p>{t('forever')}</p>
        {Boolean(workspaces?.length) && (
          <p>
            <Link href="/settings/export-import" className="font-medium text-primary underline">
              {t('exportFirst')}
            </Link>
          </p>
        )}
        <div className="space-y-2 pt-2">
          <Label htmlFor="delete-account-password" className="text-foreground">
            {t('password')}
          </Label>
          <Input
            id="delete-account-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(error)}
          />
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </div>
      </DangerConfirmDialog>
    </Card>
  )
}
