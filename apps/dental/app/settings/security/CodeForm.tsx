'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface CodeFormProps {
  id: string
  label: string
  action: string
  /** Returns the error to show, or null when the code was right. */
  onCode: (code: string) => Promise<string | null>
  /** Another button next to the main one. */
  children?: ReactNode
}

/** Asks for the six digits that the app of the phone shows. */
export function CodeForm({ id, label, action, onCode, children }: CodeFormProps) {
  const t = useTranslations('settings.security.twoStep')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (code.length !== 6) {
      setError(t('errors.sixDigits'))
      return
    }
    setBusy(true)
    const problem = await onCode(code)
    setError(problem)
    if (!problem) setCode('')
    setBusy(false)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        // Apps show the code with a space in the middle, and it gets pasted like that.
        onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className="max-w-48 text-lg tracking-[0.3em]"
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          <span>{action}</span>
        </Button>
        {children}
      </div>
    </form>
  )
}
