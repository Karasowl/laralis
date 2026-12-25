/**
 * The router of a slow connection. As in Next, the page stays until the next one arrives, and going
 * to another address meanwhile drops the jump that was on its way.
 */
import { startTransition, Suspense, useState, type ReactNode } from 'react'
import { act } from '@testing-library/react'
import { vi } from 'vitest'

interface Jump {
  arrived: boolean
  page: Promise<void>
}

let goTo: (jump: Jump | null) => void
let arrive: () => void

export const router = {
  replace: vi.fn<(path: string) => void>(() => {
    const jump: Jump = { arrived: false, page: new Promise((resolve) => { arrive = resolve }) }
    void jump.page.then(() => { jump.arrived = true })
    goTo(jump)
  }),
}

/** The next page arrives */
export const finishJump = () => act(async () => { arrive() })

/** Somebody presses the link of the page where they already are, before the next one arrives */
export const pressSamePage = () => act(async () => { startTransition(() => goTo(null)) })

function CurrentPage({ children }: { children: ReactNode }) {
  const [jump, setJump] = useState<Jump | null>(null)
  goTo = setJump
  if (jump && !jump.arrived) throw jump.page
  return jump ? null : children
}

export const SlowBrowser = ({ children }: { children: ReactNode }) => (
  <Suspense><CurrentPage>{children}</CurrentPage></Suspense>
)
