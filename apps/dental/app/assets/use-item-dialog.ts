import { useCallback, useState } from 'react'

/**
 * A dialog about one item of a list, or about a new one when it is null. It keeps the item while it
 * closes, so its texts do not change on the way out.
 */
export function useItemDialog<T>() {
  const [state, setState] = useState<{ open: boolean; item: T | null }>({ open: false, item: null })
  const show = useCallback((item: T | null) => setState({ open: true, item }), [])
  const hide = useCallback(() => setState((current) => ({ ...current, open: false })), [])
  return { ...state, show, hide }
}
