import { useCallback, useState } from 'react'

/**
 * A dialog about one item of a list, or about a new one when it is null. It keeps the item while it
 * closes, so its texts do not change on the way out.
 */
export function useItemDialog<T>() {
  const [state, setState] = useState<{ open: boolean; item: T | null }>({ open: false, item: null })
  const show = useCallback((item: T | null) => setState({ open: true, item }), [])
  const hide = useCallback(() => setState((current) => ({ ...current, open: false })), [])
  // The second click of a double click also reaches the button, while the dialog closes
  const confirm = (action: (item: T) => Promise<unknown>) => async () => {
    if (state.open && state.item) await action(state.item)
  }
  return { ...state, show, hide, confirm }
}
