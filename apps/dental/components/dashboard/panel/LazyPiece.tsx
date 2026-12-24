'use client'

import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { PanelError } from './PanelNotices'

const serverAnswers = () =>
  fetch(window.location.href, { method: 'HEAD', cache: 'no-store' }).then(() => true, () => false)

/**
 * A piece of the panel whose code downloads when it is first drawn. When the download
 * fails it offers to try again, where `next/dynamic` would take the whole app down.
 */
export function lazyPiece<Props extends object>(
  download: () => Promise<ComponentType<Props>>,
  skeleton: ReactNode
) {
  // Kept for the next time, so it is drawn at once
  let downloaded: ComponentType<Props> | null = null

  return function LazyPiece(props: Props) {
    const [Piece, setPiece] = useState<ComponentType<Props> | null>(() => downloaded)
    const [failed, setFailed] = useState(false)

    const load = useCallback(async (isRetry: boolean) => {
      setFailed(false)
      try {
        const piece = await download()
        downloaded = piece
        setPiece(() => piece)
      } catch {
        // A new version of the app takes away the code of the one on screen, and only a reload brings the new one
        if (isRetry && await serverAnswers()) window.location.reload()
        else setFailed(true)
      }
    }, [])
    useEffect(() => { if (!Piece) void load(false) }, [Piece, load])

    if (Piece) return <Piece {...props} />
    return failed ? <PanelError onRetry={() => load(true)} /> : <>{skeleton}</>
  }
}
