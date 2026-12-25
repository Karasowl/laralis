import type { WheelEvent } from 'react'

/**
 * For the onWheel of whatever wraps a form. With the pointer over it, the wheel of the mouse changes
 * the number that has the focus, and nobody notices that the price they typed is another one.
 */
export function leaveNumberOnWheel({ target }: WheelEvent) {
  if (target instanceof HTMLInputElement && target.type === 'number') target.blur()
}
