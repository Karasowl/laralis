import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { PendingRequest } from '@/lib/calendar/pending-request'
import { keepCursor, useIsOpen } from '../components/window-helpers'
import type { OpenRequest } from './components/CalendarEvent'

interface RequestList {
  requests: PendingRequest[] | null
  /** Asks for the list again */
  reload: () => Promise<PendingRequest[] | null>
}

/**
 * The request that is open in its window. Besides being touched, one can come in the address: that is
 * how the notice of a new one brings it. It leaves the address as it is read, so touching the same
 * notice again opens it again.
 */
export function useRequestWindow({ requests, reload }: RequestList, showDay: (date: string) => void) {
  const t = useTranslations('treatments.calendar.requests.result')
  const [opened, setOpened] = useState<PendingRequest | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const isHere = useIsOpen()
  const asked = useSearchParams()?.get('booking')

  const open: OpenRequest = useCallback((id, button) => {
    opener.current = button
    setOpened(requests?.find((request) => request.id === id) ?? null)
  }, [requests])

  useEffect(() => {
    if (!requests) return
    // From the address itself: once it is cleaned below there is nothing left to open
    const params = new URLSearchParams(window.location.search)
    const id = params.get('booking')
    if (!id) return
    params.delete('booking')
    const query = params.toString()
    window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname)

    const show = (request: PendingRequest) => {
      opener.current = null
      // First the calendar, which writes the address, and then the window, which adds itself to the history
      showDay(request.requested_date)
      setOpened(request)
    }
    const isAsked = (request: PendingRequest) => request.id === id
    const known = requests.find(isAsked)
    if (known) return show(known)
    // It may have arrived after this list
    void reload().then((latest) => {
      if (!isHere.current) return
      const arrived = latest?.find(isAsked)
      if (arrived) show(arrived)
      else toast.info(t('gone'), { description: t('goneDetail') })
    })
  }, [asked, requests, reload, showDay, isHere, t])

  /** The cursor goes back to what opened it or, when the answer took that away, to the list or the page behind */
  const returnCursor = useCallback((event: Event) => {
    event.preventDefault()
    const places = [
      opener.current,
      document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]'),
      document.querySelector<HTMLElement>('main button'),
    ]
    places.find((place) => place?.isConnected)?.focus({ preventScroll: true })
    keepCursor(places)
  }, [])

  return {
    /** As the last list has it. When it is not there any more it stays: the server says who answered it */
    request: opened && (requests?.find(({ id }) => id === opened.id) ?? opened),
    open,
    close: useCallback(() => setOpened(null), []),
    returnCursor,
  }
}
