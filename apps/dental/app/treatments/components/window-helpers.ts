import { useCallback, useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent, type WheelEvent } from 'react'

/**
 * The middle of the shared window shrinks to what the screen leaves. Without this a short screen,
 * or a phone lying down, cuts the buttons at the bottom.
 */
export const FIT_SCREEN = 'grid-rows-[auto_auto_minmax(0,1fr)] sm:grid-rows-[auto_minmax(0,1fr)]'

/**
 * When a form tells the person that a field is wrong. A message that comes or goes at the moment of
 * passing to the next field moves it from under the finger, and the window takes the cursor back. It
 * comes a bit later, and goes while the field is being corrected.
 */
export const CALM_MESSAGES = { mode: 'onTouched', delayError: 300 } as const

/** The last value that was there. A window still shows it while it slides out, when it is already null */
export function useLastShown<T>(value: T | null): T | null {
  const [last, setLast] = useState(value)
  if (value !== null && value !== last) setLast(value)
  return value ?? last
}

/**
 * Whether the window is still open. What was asked for from it can take long to come, and by then the
 * one that is open may be of somebody else.
 */
export function useIsOpen() {
  const isOpen = useRef(false)
  useEffect(() => {
    isOpen.current = true
    return () => { isOpen.current = false }
  }, [])
  return isOpen
}

/** For each picker, the window that opened from it where the person was last: its list or its quick window */
const lastWindows = new WeakMap<Element, Element>()

/** React also tells a picker what happens in the windows that open from it */
export function rememberWindow({ currentTarget, target }: SyntheticEvent) {
  const opened = (target as Element).closest('[role="dialog"]')
  if (opened && !opened.contains(currentTarget)) lastWindows.set(currentTarget, opened)
}

/** Tells, now or later, whether the window that is open from a picker now was closed */
export function watchWindow(pickerId: string) {
  const picker = document.getElementById(pickerId)
  const opened = picker ? lastWindows.get(picker) : undefined
  return () => !opened?.isConnected || opened.getAttribute('data-state') !== 'open'
}

/**
 * Whether what a picker gives was being added in a quick window that the person closed, to go on with the
 * one that was chosen. The button of the picker may be gone while its quick window is open, and says that
 * its list is open while somebody chooses in it.
 */
export function comesLate(pickerId: string) {
  const button = document.getElementById(pickerId)?.querySelector('[role="combobox"]')
  return button?.getAttribute('aria-expanded') === 'false' && watchWindow(pickerId)()
}

/**
 * The shared form window opens without taking the focus, and the keyboard would go on behind it.
 * This takes it there, and back to the button that opened it when it closes.
 */
export function useWindowFocus(isOpen: boolean) {
  useBackButton(isOpen)
  useEffect(() => {
    if (!isOpen) return
    // After the window before this one, if there was one, has given the focus back
    const opener = findOpener()
    const frame = requestAnimationFrame(() => {
      const windows = document.querySelectorAll<HTMLElement>('[role="dialog"]')
      const newest = windows[windows.length - 1]
      if (!newest) return
      // The blue ring is for what can be used, not for the window around it
      newest.style.outline = 'none'
      newest.focus({ preventScroll: true })
    })
    return () => {
      cancelAnimationFrame(frame)
      opener?.focus({ preventScroll: true })
      waitForRelease()
    }
  }, [isOpen])
}

/** For the windows that take the focus by themselves and do not give it back */
export function useReturnFocus(isOpen: boolean) {
  useBackButton(isOpen)
  const opener = useRef<HTMLElement | null>(null)
  const menus = useRef<(HTMLElement | null)[]>([])
  // Before the window has it
  useLayoutEffect(() => {
    if (!isOpen) return
    opener.current = findOpener()
    menus.current = findRowMenus(opener.current)
  }, [isOpen])
  // Once the window has let it go, or it would take it back
  useEffect(() => {
    if (!isOpen) return
    return () => {
      const places = [opener.current, ...menus.current]
      places.find((button) => button?.isConnected)?.focus({ preventScroll: true })
      keepCursor(places)
      waitForRelease()
    }
  }, [isOpen])

  /** For when one more Enter on the button that opened it would do the same thing again */
  return useCallback(() => { opener.current = null }, [])
}

/**
 * The Enter that closed a window may still be down, and it goes on in the button that has the cursor
 * now. That one can open the menu of the next patient and choose its first option: to charge them.
 */
function waitForRelease() {
  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.repeat) return stop()
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const stop = () => {
    document.removeEventListener('keydown', onKeyDown, true)
    document.removeEventListener('keyup', stop, true)
  }
  document.addEventListener('keydown', onKeyDown, true)
  document.addEventListener('keyup', stop, true)
}

/**
 * Where the person goes on when the button that opened the window is gone: the menu of its row or,
 * when the row left the list, the one of the next row. Never a button that does something by itself,
 * because one more Enter would do it to somebody else.
 */
export function findRowMenus(button: HTMLElement | null) {
  const cell = button?.closest('td')
  const row = cell?.parentElement
  const neighbour = row?.nextElementSibling ?? row?.previousElementSibling
  return [cell ?? button?.parentElement, cell && neighbour?.children[cell.cellIndex]]
    .map((place) => place?.querySelector<HTMLElement>('[aria-haspopup="menu"]') ?? null)
}

/** The list has been read again long before this, also on a slow connection */
const LONGEST_READ_MS = 30_000

/**
 * The list is read again after a change. When the first of these places that is there now leaves it
 * with the cursor, the cursor goes on in the next one instead of going back to the start of the page.
 */
export function keepCursor(places: (HTMLElement | null)[]) {
  const findPlace = () => places.find((place) => place?.isConnected)
  const holder = findPlace()
  if (!holder) return

  const list = new MutationObserver(() => {
    if (holder.isConnected) return
    list.disconnect()
    if (document.activeElement === document.body) findPlace()?.focus({ preventScroll: true })
  })
  list.observe(document.body, { childList: true, subtree: true })
  setTimeout(() => list.disconnect(), LONGEST_READ_MS)
}

/** With the cursor in a number, the wheel of the mouse would change it instead of moving the page */
export function keepNumber({ target }: WheelEvent) {
  if (target instanceof HTMLInputElement && target.type === 'number') target.blur()
}

type CloseWatcherClass = new () => { onclose: (() => void) | null; destroy: () => void }

/**
 * On Android people close a window with the Back button, which without this leaves the page and
 * throws away what was written. It does the same as Escape, so a list open over the window closes
 * first. A browser that cannot tell keeps going back in the page.
 */
export function useBackButton(isOpen: boolean) {
  useEffect(() => {
    const { CloseWatcher } = window as { CloseWatcher?: CloseWatcherClass }
    if (!isOpen || !CloseWatcher) return

    const watch = () => {
      const watcher = new CloseWatcher()
      watcher.onclose = () => {
        // Each one hears a single touch, and the window may stay open to ask something
        current = watch()
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      }
      return watcher
    }
    let current = watch()
    return () => current.destroy()
  }, [isOpen])
}

/**
 * An option of a menu goes away with it. The button of the menu stays, and is what gives it its name.
 * When the address opened the window nothing had the cursor, and from there the next Tab would go
 * through the whole side menu again: it goes on in the first button of the page.
 */
function findOpener(): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null
  if (!active || active === document.body) return document.querySelector('main button, main a[href]')
  const menuButtonId = active.closest('[role="menu"]')?.getAttribute('aria-labelledby')
  return menuButtonId ? document.getElementById(menuButtonId) : active
}
