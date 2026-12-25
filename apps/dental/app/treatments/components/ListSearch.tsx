'use client'

import { useEffect, useRef, useState } from 'react'
import { SearchInput } from '@/components/ui/search-input'
import { cn } from '@/lib/utils'

interface ListSearchProps {
  search: string
  onSearch: (search: string) => void
  placeholder: string
  /** The whole sentence for a screen reader, when the box shows less */
  label?: string
  /** How many were found. Undefined while the list has not arrived */
  total?: number
  /** What the list is made of, for that many */
  noun?: string
  className?: string
}

export function ListSearch({ search, onSearch, placeholder, label, total, noun, className }: ListSearchProps) {
  // Kept here so that typing repaints this box and not the whole table
  const [text, setText] = useState(search)

  // The search of the address, and after it the ones sent from here that it does not have yet. On a
  // slow phone they come back one by one, when the person has already written more
  const searches = useRef([search])
  useEffect(() => {
    const place = searches.current.indexOf(search)
    searches.current = place < 0 ? [search] : searches.current.slice(place)
    // It is not from here: the person went back or cleared the filters
    if (place < 0) setText(search)
  }, [search])

  const send = (typed: string) => {
    const next = typed.trim()
    if (searches.current[searches.current.length - 1] !== next) searches.current.push(next)
    onSearch(typed)
  }

  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between', className)}>
      <SearchInput
        value={text}
        onChange={setText}
        onSearch={send}
        placeholder={placeholder}
        label={label}
        containerClassName="max-w-md flex-1"
      />
      <p className="shrink-0 text-sm text-muted-foreground" aria-live="polite">
        {total !== undefined && (
          <span>
            <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">
              {total}
            </span>{' '}
            <span>{noun}</span>
          </span>
        )}
      </p>
    </div>
  )
}
