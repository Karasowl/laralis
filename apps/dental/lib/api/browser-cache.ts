import { useEffect, useLayoutEffect } from 'react'
import { mutate } from 'swr'
import { expireAnswers, isUpToDate, stopSharing } from './browser'

/**
 * What the browser remembers of /api, so that coming back to a screen shows it at once.
 *
 * The content lives in the memory of SWR and only while the tab is open. It is never trusted after a
 * change: what is on screen is asked again and the rest is forgotten, so nobody sees an old number
 * after saving. When the clinic changes, everything is forgotten.
 */

/** How many addresses that are not on screen are kept, so a long day does not fill a small phone. */
const MAX_IDLE = 60
/** Lets the hook that saved ask first for its own list, which is what the person is looking at. */
const REFRESH_DELAY_MS = 50

const NAMES_ITS_CLINIC = /[?&]clinic(Id|_id)=/

// Addresses that mounted components show, with how many show each one.
const onScreen = new Map<string, number>()
// Addresses that were on screen before, the ones that left last at the end.
const idle = new Set<string>()
const refreshers = new Set<() => void>()

// useLayoutEffect warns on the server, where there is nothing to do.
export const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Every hook that shows an address of the API registers it here. */
export function useOnScreen(key: string | null) {
  useBrowserLayoutEffect(() => {
    if (!key) return
    idle.delete(key)
    onScreen.set(key, (onScreen.get(key) ?? 0) + 1)
    return () => {
      const others = (onScreen.get(key) ?? 1) - 1
      if (others > 0) {
        onScreen.set(key, others)
        return
      }
      onScreen.delete(key)
      stopSharing(key)
      idle.add(key)
      if (idle.size > MAX_IDLE) forget(idle.values().next().value as string)
    }
  }, [key])
}

/** For hooks that keep their own data: called when what they show has to be asked again. */
export function useRefresher(refresh: () => void) {
  useEffect(() => {
    refreshers.add(refresh)
    return () => {
      refreshers.delete(refresh)
    }
  }, [refresh])
}

/** Asks again for what is on screen, which stays visible meanwhile, and forgets the rest. */
export function refreshScreen() {
  forgetIdle()
  for (const key of Array.from(onScreen.keys())) {
    if (!isUpToDate(key)) void mutate(key)
  }
  refreshers.forEach((refresh) => refresh())
}

/**
 * The active clinic changed. An address that does not name its clinic was answered for the previous
 * one, so its content leaves the screen now and is asked again. `keep` is shown until it is answered.
 */
export function clearScreen(keep: string) {
  forgetIdle()
  for (const key of Array.from(onScreen.keys())) {
    if (isUpToDate(key) || NAMES_ITS_CLINIC.test(key)) continue
    if (key === keep) void mutate(key)
    else void mutate(key, undefined, { revalidate: true })
  }
}

function forgetIdle() {
  Array.from(idle).forEach(forget)
}

function forget(key: string) {
  idle.delete(key)
  // Nobody shows it, so nothing is requested. Without revalidate, SWR would remember that it asked a
  // moment ago and leave the next visit without data.
  void mutate(key, undefined, { revalidate: true })
}

let changing = 0
let pendingRefresh: ReturnType<typeof setTimeout> | undefined

export function changeStarted() {
  changing += 1
}

/** The screen is refreshed after the last of several changes in a row, not once for each. */
export function changeFinished() {
  changing -= 1
  expireAnswers()
  forgetIdle()
  clearTimeout(pendingRefresh)
  if (changing === 0) pendingRefresh = setTimeout(refreshScreen, REFRESH_DELAY_MS)
}
