'use client'

import { useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { Edit3, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useWorkspace } from '@/contexts/workspace-context'
import { useUnsavedWork } from '@/hooks/use-unsaved-work'

const FIELDS = ['first_name', 'last_name', 'phone'] as const
type Profile = Record<(typeof FIELDS)[number], string>

const INPUT = {
  first_name: { type: 'text', autoComplete: 'given-name', maxLength: 100 },
  last_name: { type: 'text', autoComplete: 'family-name', maxLength: 100 },
  phone: { type: 'tel', autoComplete: 'tel', maxLength: 40 },
} as const

export type UserMetadata = Partial<Profile & { full_name: string }>

/** Accounts that only have the full name start with it as the first name, so it is not lost. */
export function profileOf(metadata: UserMetadata | null | undefined): Profile {
  const { first_name: first, last_name: last, full_name: full, phone } = metadata ?? {}
  return { first_name: first || (last ? '' : full) || '', last_name: last || '', phone: phone || '' }
}

/** Name and phone of the person, to read and to edit. */
export function ProfileClient({ user }: { user: { user_metadata?: UserMetadata } | null }) {
  const t = useTranslations('settings.account.profile')
  const { refreshUser } = useWorkspace()
  const [draft, setDraft] = useState<Profile | null>(null)
  const [saving, setSaving] = useState(false)
  const profile = profileOf(user?.user_metadata)
  useUnsavedWork(draft !== null && FIELDS.some((field) => draft[field] !== profile[field]))

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    const response = await fetch('/api/account/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
    }).catch(() => null)
    if (response?.ok) {
      await refreshUser()
      toast.success(t('saved'))
      setDraft(null)
    } else toast.error(t('failed'))
    setSaving(false)
  }

  return (
    <Card>
      <CardContent className="p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{t('title')}</h2>
          {!draft && (
            <Button variant="outline" onClick={() => setDraft(profile)} disabled={!user}>
              <Edit3 className="mr-2 h-4 w-4" aria-hidden />
              {t('edit')}
            </Button>
          )}
        </div>

        {draft ? (
          <form onSubmit={save} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              {FIELDS.map((field) => (
                <div key={field} className="space-y-2">
                  <Label htmlFor={field}>{t(field)}</Label>
                  <Input
                    id={field}
                    {...INPUT[field]}
                    value={draft[field]}
                    onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setDraft(null)} disabled={saving}>
                {t('cancel')}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                <span>{t('save')}</span>
              </Button>
            </div>
          </form>
        ) : (
          <dl className="grid gap-4 text-sm md:grid-cols-3">
            {FIELDS.map((field) => (
              <div key={field}>
                <dt className="text-muted-foreground">{t(field)}</dt>
                <dd className="mt-1 break-words font-medium">{profile[field] || t('missing')}</dd>
              </div>
            ))}
          </dl>
        )}
      </CardContent>
    </Card>
  )
}
