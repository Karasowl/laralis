'use client'

import * as React from 'react'
import { usePathname } from 'next/navigation'

/**
 * The Back button of the phone closes what is open on top of the page (window, drawer, menu)
 * instead of leaving the page with a half-filled form.
 *
 * Every open layer adds one entry to the browser history. The entry stays there when the layer
 * closes in any other way: removing it would cancel a navigation that starts at the same time,
 * such as "save and go to the list". The next layer reuses it, and going back skips it.
 */
const DEPTH = '__openLayers'

let layers: HTMLElement[] = []
let last = { depth: 0, url: '' }
let dropping = false

const depthOf = (state: unknown) => Number((state as Record<string, unknown> | null)?.[DEPTH] ?? 0)
const openLayers = () => layers.filter((layer) => layer.isConnected && layer.dataset.state !== 'closed')

function rememberEntry() {
  last = { depth: depthOf(window.history.state), url: window.location.href }
}

function addEntryIfNeeded() {
  const depth = openLayers().length
  if (depth <= depthOf(window.history.state)) return
  // Keeps the state of Next.js, so its router sees the same page on both entries.
  window.history.pushState({ ...window.history.state, [DEPTH]: depth }, '')
  rememberEntry()
}

function handleBack() {
  const from = last
  rememberEntry()
  if (dropping) return
  const wentBackInThisPage = last.url === from.url && last.depth < from.depth
  if (!wentBackInThisPage) return

  if (openLayers().length <= last.depth) {
    window.history.back()
    return
  }
  // Escape already closes the layer on top and only that one.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  // A window that asks before closing, or that cannot be closed, is still there.
  window.setTimeout(addEntryIfNeeded, 0)
}

const BACK_TAKES_AT_MOST_MS = 500

/**
 * Takes out the entries of the layers that are closed. For a page that is about to load from the start in the
 * place of this one: they would stay under it, and going back would load it again instead of leaving.
 */
export function dropClosedLayers(): Promise<void> {
  const depth = depthOf(window.history.state)
  if (depth === 0 || openLayers().length > 0) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      dropping = false
      window.clearTimeout(timer)
      window.removeEventListener('popstate', done)
      resolve()
    }
    const timer = window.setTimeout(done, BACK_TAKES_AT_MOST_MS)
    dropping = true
    window.addEventListener('popstate', done)
    window.history.go(-depth)
  })
}

/** Goes inside the content of a dialog, drawer or menu. */
export function CloseOnBack() {
  const marker = React.useRef<HTMLSpanElement>(null)

  React.useEffect(() => {
    const layer = marker.current?.closest<HTMLElement>('[data-state]')
    if (!layer) return
    layers = [...layers, layer]
    addEntryIfNeeded()
    return () => {
      layers = layers.filter((other) => other !== layer)
    }
  }, [])

  return <span ref={marker} hidden />
}

/** Goes once in the root layout. */
export function CloseOnBackListener() {
  const pathname = usePathname()

  React.useEffect(() => {
    window.addEventListener('popstate', handleBack)
    return () => window.removeEventListener('popstate', handleBack)
  }, [])

  React.useEffect(rememberEntry, [pathname])

  return null
}
