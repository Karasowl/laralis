import { useEffect, useRef } from 'react'

/**
 * Saves what the form of a dialog holds and closes it. With a weak signal the server may store it and
 * its answer get lost, or arrive when the person already closed this form and opened another one.
 */
export function useDialogSave<T>(
  open: boolean,
  onSave: (changes: T, newId?: string) => Promise<boolean>,
  onClose: () => void
) {
  const timesOpened = useRef(0)
  const unanswered = useRef<{ content: string; id?: string } | null>(null)

  useEffect(() => {
    if (!open) return
    timesOpened.current += 1
    unanswered.current = null
  }, [open])

  return async (changes: T) => {
    const opening = timesOpened.current
    const content = JSON.stringify(changes)
    // The same content keeps its id, so the server knows that it is not another item. The browser
    // only gives ids over https
    if (unanswered.current?.content !== content) unanswered.current = { content, id: crypto.randomUUID?.() }
    const saved = await onSave(changes, unanswered.current.id)
    if (saved && timesOpened.current === opening) onClose()
  }
}

/** A change may arrive without its answer, so after a failure the list is read again */
export async function reloadOnFailure(change: Promise<boolean>, reload: () => Promise<void>): Promise<boolean> {
  const done = await change
  if (!done) void reload()
  return done
}
