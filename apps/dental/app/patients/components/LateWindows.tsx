'use client'

import type { ReactNode } from 'react'
import { useLateWindows, type WindowsState } from '../use-late-windows'

interface LateWindowsProps<Windows> extends WindowsState {
  download: () => Promise<Windows>
  children: (windows: Windows) => ReactNode
}

/** Apart from the screen, so when their code arrives nobody draws the whole list again */
export function LateWindows<Windows>({ download, children, ...state }: LateWindowsProps<Windows>) {
  const windows = useLateWindows(download, state)
  return <>{windows && children(windows)}</>
}
