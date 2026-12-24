'use client'

import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { PanelError } from './PanelNotices'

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

    const load = useCallback(() => {
      setFailed(false)
      download().then(
        (piece) => {
          downloaded = piece
          setPiece(() => piece)
        },
        () => setFailed(true)
      )
    }, [])
    useEffect(() => { if (!Piece) load() }, [Piece, load])

    if (Piece) return <Piece {...props} />
    return failed ? <PanelError onRetry={load} /> : <>{skeleton}</>
  }
}
