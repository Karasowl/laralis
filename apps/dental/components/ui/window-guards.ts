'use client'

import * as React from 'react'

/** One element, two places that need it: the window itself and whoever uses the window. */
export function useSharedRef<T>(own: React.MutableRefObject<T | null>, given: React.ForwardedRef<T>) {
  return React.useCallback((node: T | null) => {
    own.current = node
    if (typeof given === 'function') given(node)
    else if (given) given.current = node
  }, [own, given])
}

/**
 * What gets the focus back, in order. The menu or the list that opened the window is about to disappear
 * with its options, and then it is the button of that menu or list.
 */
function currentOpeners() {
  const active = document.activeElement as HTMLElement | null
  const menuButtonId = active?.closest('[role="menu"]')?.getAttribute('aria-labelledby')
  const listId = active?.closest('[data-radix-popper-content-wrapper]')?.querySelector('[role="dialog"]')?.id
  return [
    menuButtonId ? document.getElementById(menuButtonId) : null,
    active,
    listId ? document.querySelector<HTMLElement>(`[aria-controls="${listId}"]`) : null,
  ]
}

/**
 * Gives the focus back to what opened the window, without moving the page.
 * Radix only does it for windows that have their own Trigger, and most of ours are opened from state.
 */
export function useReturnFocus() {
  const openers = React.useRef<(HTMLElement | null)[]>([])

  const rememberOpener = React.useCallback(() => {
    openers.current = currentOpeners()
  }, [])

  const returnFocus = React.useCallback((event: Event) => {
    event.preventDefault()
    openers.current.find((opener) => opener?.isConnected)?.focus({ preventScroll: true })
  }, [])

  return { rememberOpener, returnFocus }
}

/** Nobody reads something new and answers it in less */
const DOUBLE_TAP_MS = 500

/**
 * A button may appear right where another one was tapped, and a double tap would press both.
 * Goes in `onClickCapture` of what contains the new button, and starts to count again when `shown` changes.
 * The click of a key does not count, so a button that the keyboard can reach by accident needs it in
 * `onKeyDownCapture` too.
 */
export function useDoubleTapGuard(shown?: string | number) {
  // Until it is on screen nobody can have read it
  const shownAt = React.useRef(Infinity)
  React.useEffect(() => {
    shownAt.current = Date.now()
  }, [shown])

  return (event: React.MouseEvent | React.KeyboardEvent) => {
    const isAnswer = 'key' in event ? event.key === 'Enter' || event.key === ' ' : event.detail > 0
    if (!isAnswer || Date.now() - shownAt.current >= DOUBLE_TAP_MS) return
    event.preventDefault()
    event.stopPropagation()
  }
}

const FIELDS =
  'input:not([type=hidden]), textarea, select, [role=combobox], [role=checkbox], [role=switch], [role=radio], [aria-pressed]'

function readFields(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(FIELDS), (field) => {
    if (field instanceof HTMLInputElement && (field.type === 'checkbox' || field.type === 'radio')) return field.checked
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) return field.value
    // Selectors, switches and option buttons are drawn with buttons: what they show is their value
    return `${field.getAttribute('aria-checked') ?? field.getAttribute('aria-pressed') ?? ''} ${field.textContent}`
  }).join('\n')
}

/**
 * Knows if the person left something different inside a window: a text, an option, a date, a new row.
 * It compares with how the window was at the first touch or key, once it had finished loading.
 */
export function useChangedInside(ref: React.RefObject<HTMLElement>) {
  const before = React.useRef<string | null>(null)

  const remember = React.useCallback(() => {
    if (before.current === null && ref.current) before.current = readFields(ref.current)
  }, [ref])

  const isChanged = React.useCallback(
    () => before.current !== null && ref.current !== null && readFields(ref.current) !== before.current,
    [ref]
  )

  const forget = React.useCallback(() => {
    before.current = null
  }, [])

  return { isChanged, forget, watch: { onPointerDownCapture: remember, onKeyDownCapture: remember } }
}

type OutsideEvent = CustomEvent<{ originalEvent: Event }>

/**
 * A tap outside does not close the window right after it opens, nor when there is something written in it.
 * Other layers of the app (menus, nested windows) are never "outside".
 */
export function useOutsideGuard(isChanged: () => boolean) {
  const openedAt = React.useRef(0)
  React.useEffect(() => {
    openedAt.current = Date.now()
  }, [])

  return React.useCallback((event: OutsideEvent) => {
    const target = (event.detail.originalEvent.target ?? event.target) as HTMLElement | null
    if (target?.closest?.('[data-allow-interact-outside]')) return
    if (isChanged() || Date.now() - openedAt.current < 250) event.preventDefault()
  }, [isChanged])
}

/**
 * Takes the person to the first field that was not accepted. On a phone it can be far above the
 * button to save, and saving seemed to do nothing.
 */
export function goToFirstProblem(root: HTMLElement | null) {
  // Some forms write the message by hand, next to a field that does not say it is wrong
  const problem = root?.querySelector<HTMLElement>('[aria-invalid="true"], p.text-destructive')
  if (!problem) return
  const field = problem.matches('p')
    ? problem.parentElement?.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select, button')
    : problem
  field?.focus({ preventScroll: true })
  problem.scrollIntoView({ block: 'center' })
}
