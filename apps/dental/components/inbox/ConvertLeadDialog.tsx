'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { sendToInbox } from '@/app/inbox/use-inbox'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

interface ConvertLeadDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  conversationId: string
  defaultName?: string | null
  defaultPhone?: string | null
  defaultEmail?: string | null
  onConverted: () => Promise<unknown>
}

const EMPTY = { firstName: '', lastName: '', phone: '', email: '', notes: '' }
type Field = keyof typeof EMPTY

const INPUTS = [
  { field: 'firstName', id: 'first-name', type: 'text', maxLength: 120 },
  { field: 'lastName', id: 'last-name', type: 'text', maxLength: 120 },
  { field: 'phone', id: 'phone', type: 'tel', maxLength: 40 },
  { field: 'email', id: 'email', type: 'email', maxLength: 200 },
] as const

/** Makes a patient of the person who wrote. */
export function ConvertLeadDialog({
  open,
  onOpenChange,
  conversationId,
  defaultName,
  defaultPhone,
  defaultEmail,
  onConverted,
}: ConvertLeadDialogProps) {
  const t = useTranslations('inbox.convert')
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    const [firstName = '', ...rest] = (defaultName ?? '').trim().split(/\s+/)
    setValues({ ...EMPTY, firstName, lastName: rest.join(' '), phone: defaultPhone ?? '', email: defaultEmail ?? '' })
    setErrors({})
    // Only when it opens: a refresh of the list must not erase what is being written.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const findErrors = () => {
    const found: Partial<Record<Field, string>> = {}
    if (!values.firstName.trim()) found.firstName = t('errors.firstName')
    if (values.email.trim() && !/^\S+@\S+\.\S+$/.test(values.email.trim())) found.email = t('errors.email')
    if (values.phone.trim() && values.phone.replace(/\D/g, '').length < 7) found.phone = t('errors.phone')
    return found
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    const found = findErrors()
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    const person = Object.fromEntries(Object.entries(values).map(([field, value]) => [field, value.trim() || undefined]))
    const { ok, code, status, data } = await sendToInbox('convert', { conversationId, ...person })
    setSaving(false)
    if (ok) {
      toast.success(t(data.alreadyLinked ? 'alreadyLinked' : 'success'))
      onOpenChange(false)
      await onConverted()
    } else if (code === 'DUPLICATE_PATIENT_EMAIL') setErrors({ email: t(`errors.${code}`) })
    else if (code === 'DUPLICATE_PATIENT_NAME') setErrors({ lastName: t(`errors.${code}`) })
    else toast.error(t(status === 403 ? 'errors.notAllowed' : 'errors.generic'))
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[480px]" data-testid="inbox-convert-dialog">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {INPUTS.map(({ field, id, type, maxLength }) => (
              <div key={field} className="space-y-2">
                <Label htmlFor={`convert-${id}`}>{t(field)}</Label>
                <Input
                  id={`convert-${id}`}
                  data-testid={`inbox-convert-${id}`}
                  type={type}
                  maxLength={maxLength}
                  value={values[field]}
                  onChange={(event) => setValues((previous) => ({ ...previous, [field]: event.target.value }))}
                  aria-invalid={Boolean(errors[field])}
                  aria-describedby={errors[field] ? `convert-${id}-error` : undefined}
                />
                {errors[field] && (
                  <p id={`convert-${id}-error`} role="alert" className="text-sm text-destructive">
                    {errors[field]}
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <Label htmlFor="convert-notes">{t('notes')}</Label>
            <Textarea
              id="convert-notes"
              data-testid="inbox-convert-notes"
              rows={3}
              maxLength={2000}
              value={values.notes}
              onChange={(event) => setValues((previous) => ({ ...previous, notes: event.target.value }))}
              placeholder={t('notesPlaceholder')}
            />
          </div>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              data-testid="inbox-convert-cancel"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              {t('cancel')}
            </Button>
            <Button type="submit" data-testid="inbox-convert-submit" disabled={saving}>
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <UserPlus className="mr-2 h-4 w-4" aria-hidden />
              )}
              <span>{t('confirm')}</span>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
