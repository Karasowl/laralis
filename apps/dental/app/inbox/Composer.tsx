'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { sendToInbox } from './use-inbox'

interface ComposerProps {
  conversationId: string
  isClosed: boolean
  draft: string
  onDraft: (draft: string) => void
  /** On a phone Enter starts another line, as in every chat. */
  sendsWithEnter: boolean
  /** Something was stored: the message, or at least the attempt. */
  onStored: () => Promise<unknown>
}

export function Composer({ conversationId, isClosed, draft, onDraft, sendsWithEnter, onStored }: ComposerProps) {
  const t = useTranslations('inbox')
  const [sending, setSending] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)

  // Grows with the text, up to the limit of its class.
  useEffect(() => {
    if (!field.current) return
    field.current.style.height = 'auto'
    field.current.style.height = `${field.current.scrollHeight + 2}px`
  }, [draft])

  const send = async () => {
    const content = draft.trim()
    if (!content || sending) return
    setSending(true)
    const { ok, code, status } = await sendToInbox('reply', { conversationId, content })
    if (ok) onDraft('')
    // The text stays written, to try again.
    else if (code === 'CONVERSATION_CLOSED') toast.error(t('errors.closed'))
    else toast.error(t(status === 403 ? 'errors.notAllowed' : 'errors.sendMessage'))
    await onStored()
    setSending(false)
  }

  return (
    <div className="flex items-end gap-2 border-t p-3 sm:p-4">
      <Textarea
        ref={field}
        data-testid="inbox-reply-textarea"
        rows={1}
        value={draft}
        onChange={(event) => onDraft(event.target.value)}
        placeholder={t(isClosed ? 'composer.closedNotice' : sendsWithEnter ? 'composer.sendHint' : 'composer.placeholder')}
        aria-label={t('composer.label')}
        onKeyDown={(event) => {
          if (!sendsWithEnter || event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
          event.preventDefault()
          void send()
        }}
        disabled={isClosed}
        className="max-h-32 min-h-11 flex-1 resize-none"
      />
      <Button
        type="button"
        data-testid="inbox-reply-submit"
        onClick={send}
        disabled={sending || isClosed || !draft.trim()}
        aria-label={t('actions.reply')}
        className="shrink-0 px-3 sm:px-4"
      >
        {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
        <span className="ml-2 hidden sm:inline">{t('actions.reply')}</span>
      </Button>
    </div>
  )
}
