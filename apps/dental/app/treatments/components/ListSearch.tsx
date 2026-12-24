'use client'

import { useEffect, useState } from 'react'
import { SearchInput } from '@/components/ui/search-input'
import { cn } from '@/lib/utils'

interface ListSearchProps {
  search: string
  onSearch: (search: string) => void
  placeholder: string
  /** How many were found. Undefined while the list has not arrived */
  total: number | undefined
  /** What the list is made of, for that many */
  noun: string
  className?: string
}

export function ListSearch({ search, onSearch, placeholder, total, noun, className }: ListSearchProps) {
  // Kept here so that typing repaints this box and not the whole table
  const [text, setText] = useState(search)

  // Going back or clearing the address changes the search from outside
  useEffect(() => {
    setText((current) => (current.trim() === search ? current : search))
  }, [search])

  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between', className)}>
      <SearchInput
        value={text}
        onChange={setText}
        onSearch={onSearch}
        placeholder={placeholder}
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
