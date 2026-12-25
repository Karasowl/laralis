'use client'

import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form'
import { NOTICE_ID } from './ChangedMeanwhile'
import { focusField } from './PickerField'

/**
 * What may be saved of the form that is open: the values it was opened with and, when no answer came,
 * also the ones that were sent. Whatever is different from any of them still has to be sent, or a wrong
 * price that was put right after losing the connection would stay.
 */
export function useSavedValues<Values extends FieldValues>(form: UseFormReturn<Values>) {
  /** The first ones are those it was opened with */
  const maybeSaved = useRef<Values[]>([form.getValues()])
  /** What somebody else wrote with the form open */
  const [changed, setChanged] = useState<Partial<Values>>()

  const openWith = (values: Values) => {
    maybeSaved.current = [values]
    setChanged(undefined)
    form.reset(values)
  }

  const hasChanges = () => {
    const onScreen = JSON.stringify(form.getValues())
    return maybeSaved.current.some((saved) => JSON.stringify(saved) !== onScreen)
  }

  /** Nobody answered, so these may be saved too */
  const addSent = (values: Values) => {
    maybeSaved.current = [...maybeSaved.current, values]
  }

  /** The server said what is saved now */
  const learn = (now: Partial<Values>) => {
    maybeSaved.current = maybeSaved.current.map((saved) => ({ ...saved, ...now }))
  }

  /** From here on the person has seen it, so saving again goes through unless it changes once more */
  const showChanged = (now: Partial<Values>) => {
    const [opened] = maybeSaved.current
    for (const field of Object.keys(now) as Path<Values>[]) {
      // What this person did not touch must not go back to what it was
      const isTheirs = JSON.stringify(form.getValues(field)) !== JSON.stringify(opened[field])
      if (!isTheirs) form.setValue(field, now[field] as Values[typeof field])
    }
    learn(now)
    flushSync(() => setChanged(now))
    focusField(NOTICE_ID)
  }

  return { maybeSaved, changed, openWith, hasChanges, addSent, learn, showChanged }
}
