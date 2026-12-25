/**
 * What the person changed in an item that already existed, as it is sent. Somebody may have corrected
 * the rest from another device while this form was open, and sending it again would undo that.
 */
export function changedValues<T extends object>(sent: T, before: object, typed: object = sent): Partial<T> {
  const text = (source: object, key: string) => JSON.stringify((source as Record<string, unknown>)[key])
  return Object.fromEntries(
    Object.entries(sent).filter(([key]) => text(typed, key) !== text(before, key))
  ) as Partial<T>
}
