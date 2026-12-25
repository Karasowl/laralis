import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

/** Layout of the pages that only help while programming. For the people who use the app they do not exist. */
export function DeveloperOnly({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === 'production') notFound()
  return children
}
