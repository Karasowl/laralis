'use client'

import { useRef } from 'react'
import { useTranslations } from 'next-intl'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/** The link of an invitation, for the person who invites to share it. */
export function InviteLink({ path, email }: { path: string; email: string }) {
  const t = useTranslations('team.invite.link')
  const input = useRef<HTMLInputElement>(null)
  const url = `${window.location.origin}${path}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t('copied'))
    } catch {
      // Without permission for the clipboard, at least it is ready to be copied by hand.
      input.current?.select()
      toast.info(t('copyByHand'))
    }
  }

  return (
    <div className="space-y-3">
      <Label htmlFor="invite-link" className="break-words">
        {t('label', { email })}
      </Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input id="invite-link" ref={input} value={url} readOnly onFocus={(event) => event.target.select()} />
        <Button type="button" onClick={copy} className="shrink-0 px-4">
          <Copy className="mr-2 h-4 w-4" aria-hidden />
          {t('copy')}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t('hint')}</p>
    </div>
  )
}
