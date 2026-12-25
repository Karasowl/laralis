'use client'

import { useTranslations } from 'next-intl'
import { Copy, ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface BookingLinkCardProps {
  enabled: boolean
  onEnabledChange: (enabled: boolean) => void
  slug: string
  onSlugChange: (slug: string) => void
  slugError?: string
  /** The page as it is stored: what is being written does not exist yet. */
  savedSlug: string | null
  isOpen: boolean
}

export function BookingLinkCard({
  enabled,
  onEnabledChange,
  slug,
  onSlugChange,
  slugError,
  savedSlug,
  isOpen,
}: BookingLinkCardProps) {
  const t = useTranslations('settings.booking')
  const url = `${window.location.origin}/book/${savedSlug}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t('link_copied'))
    } catch {
      toast.error(t('errors.copy'))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('enable_title')}</CardTitle>
        <CardDescription>{t('enable_description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <SwitchRow id="booking-enabled" label={t('enable_switch')} checked={enabled} onCheckedChange={onEnabledChange} />
        <div className="space-y-2">
          <Label htmlFor="booking-slug">{t('slug_label')}</Label>
          <Input
            id="booking-slug"
            maxLength={80}
            value={slug}
            onChange={(event) => onSlugChange(event.target.value)}
            placeholder={t('slug_placeholder')}
            autoCapitalize="off"
            aria-invalid={Boolean(slugError)}
            aria-describedby="booking-slug-help"
          />
          <p id="booking-slug-help" role={slugError ? 'alert' : undefined} className={slugError ? 'text-sm text-destructive' : 'text-xs text-muted-foreground'}>
            {slugError ?? t('slug_help')}
          </p>
        </div>
        {isOpen && savedSlug ? (
          <div className="flex flex-col gap-3 rounded-lg border p-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium">{t('public_link')}</p>
              <p className="break-all text-sm text-muted-foreground">{url}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={copy}>
                <Copy className="mr-2 h-4 w-4" aria-hidden />
                {t('copy_link')}
              </Button>
              <Button type="button" variant="outline" asChild>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-2 h-4 w-4" aria-hidden />
                  {t('open_link')}
                </a>
              </Button>
            </div>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t('link_pending')}</p>
        )}
      </CardContent>
    </Card>
  )
}
