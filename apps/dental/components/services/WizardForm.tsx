'use client'

import type { FormHTMLAttributes } from 'react'

/** The wizard is drawn inside the form of the treatment, so its own forms must not submit that one too. */
export function WizardForm({ onSubmit, ...props }: FormHTMLAttributes<HTMLFormElement>) {
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.stopPropagation()
        onSubmit?.(event)
      }}
      {...props}
    />
  )
}
