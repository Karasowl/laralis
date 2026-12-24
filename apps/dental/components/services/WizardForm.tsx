'use client'

import type { FormHTMLAttributes } from 'react'

interface WizardFormProps extends FormHTMLAttributes<HTMLFormElement> {
  /** It is being saved. Its button is not disabled meanwhile, because it would lose the keyboard. */
  busy?: boolean
}

/** The wizard is drawn inside the form of the treatment, so its own forms must not submit that one too. */
export function WizardForm({ onSubmit, busy, ...props }: WizardFormProps) {
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.stopPropagation()
        if (busy) event.preventDefault()
        else onSubmit?.(event)
      }}
      {...props}
    />
  )
}
