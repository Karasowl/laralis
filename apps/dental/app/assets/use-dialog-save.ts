import { useCallback, useEffect, useRef } from 'react'

/**
 * Gives an id to what is about to be created. The same content keeps its id, so when the answer gets
 * lost and the person saves again the server knows that it is not another item.
 */
export function useNewId() {
  const last = useRef<{ content: string; id?: string } | null>(null)
  const idFor = (item: unknown) => {
    const content = JSON.stringify(item)
    // The browser only gives ids over https
    if (last.current?.content !== content) last.current = { content, id: crypto.randomUUID?.() }
    return last.current.id
  }
  const forget = useCallback(() => { last.current = null }, [])
  return { idFor, forget }
}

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
  const { idFor, forget } = useNewId()

  useEffect(() => {
    if (!open) return
    timesOpened.current += 1
    forget()
  }, [open, forget])

  return async (changes: T) => {
    const opening = timesOpened.current
    const saved = await onSave(changes, idFor(changes))
    if (saved && timesOpened.current === opening) onClose()
  }
}

/** A change may arrive without its answer, so after a failure the list is read again */
export async function reloadOnFailure(change: Promise<boolean>, reload: () => Promise<void>): Promise<boolean> {
  const done = await change
  if (!done) void reload()
  return done
}
