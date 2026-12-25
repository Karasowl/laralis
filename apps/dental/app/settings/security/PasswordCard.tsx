'use client'

import { useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useWorkspace } from '@/contexts/workspace-context'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'

const FIELDS = ['current', 'new', 'confirm'] as const
type Field = (typeof FIELDS)[number]
const EMPTY: Record<Field, string> = { current: '', new: '', confirm: '' }
const MIN_LENGTH = 8

export function PasswordCard() {
  const t = useTranslations('settings.security.password')
  const { user } = useWorkspace()
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [visible, setVisible] = useState(false)
  const [saving, setSaving] = useState(false)
  useUnsavedWork(FIELDS.some((field) => values[field] !== ''))

  const findErrors = () => {
    const found: Partial<Record<Field, string>> = {}
    if (!values.current) found.current = t('errors.required')
    if (values.new.length < MIN_LENGTH) found.new = t('errors.tooShort', { count: MIN_LENGTH })
    else if (values.new === values.current) found.new = t('errors.same')
    if (values.confirm !== values.new) found.confirm = t('errors.mismatch')
    return found
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const found = findErrors()
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    const response = await fetch('/api/account/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: values.current, newPassword: values.new }),
    }).catch(() => null)
    const { code, allClosed } = (await response?.json().catch(() => null)) ?? {}
    if (response?.ok) {
      if (allClosed) toast.success(t('saved'))
      else toast.warning(t('savedSome'))
      setValues(EMPTY)
      setVisible(false)
    } else if (code === 'WRONG_PASSWORD') setErrors({ current: t('errors.wrong') })
    else toast.error(t(code === 'TOO_MANY_ATTEMPTS' ? 'errors.tooMany' : 'errors.failed'))
    setSaving(false)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate className="space-y-4">
          {/* Tells the password manager whose password this is. */}
          <input type="email" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
          <div className="grid gap-4 md:grid-cols-3">
            {FIELDS.map((field) => (
              <div key={field} className="space-y-2">
                <Label htmlFor={`password-${field}`}>{t(field)}</Label>
                <Input
                  id={`password-${field}`}
                  type={visible ? 'text' : 'password'}
                  value={values[field]}
                  onChange={(event) => setValues((previous) => ({ ...previous, [field]: event.target.value }))}
                  autoComplete={field === 'current' ? 'current-password' : 'new-password'}
                  aria-invalid={Boolean(errors[field])}
                  aria-describedby={errors[field] ? `password-${field}-error` : undefined}
                />
                {errors[field] && (
                  <p id={`password-${field}-error`} role="alert" className="text-sm text-destructive">
                    {errors[field]}
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center">
              <Checkbox id="show-passwords" checked={visible} onCheckedChange={(checked) => setVisible(Boolean(checked))} />
              <Label htmlFor="show-passwords" className="flex min-h-11 cursor-pointer items-center pl-3 text-sm font-normal">
                {t('show')}
              </Label>
            </div>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <span>{t('save')}</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
