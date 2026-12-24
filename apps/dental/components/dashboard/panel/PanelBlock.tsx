import type { ReactNode } from 'react'
import { PanelError } from './PanelNotices'
import type { PanelQuery } from './use-panel-query'

interface PanelBlockProps<T> {
  query: PanelQuery<T>
  /** As tall as the content, so the page does not move when it arrives. */
  skeleton: ReactNode
  children: (data: T) => ReactNode
}

/** A piece of the panel with the states that every request can have. */
export function PanelBlock<T>({ query, skeleton, children }: PanelBlockProps<T>) {
  if (query.data !== null) return <>{children(query.data)}</>
  if (query.failed) return <PanelError onRetry={query.retry} />
  return query.loading ? <>{skeleton}</> : null
}
