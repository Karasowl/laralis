'use client'

import { useState, type MutableRefObject } from 'react'
import { flushSync } from 'react-dom'
import { useTranslations } from 'next-intl'
import { focusField } from './PickerField'

const NOTICE_ID = 'changed-meanwhile'

/** What somebody else wrote in the texts of a form while it was open */
export function useChangedMeanwhile<Values extends object>(opened: MutableRefObject<Values>) {
  const [changed, setChanged] = useState<Partial<Values>>()

  const showChanged = (now: Partial<Values>) => {
    // From here on the person has seen it, so saving again goes through unless it changes once more
    opened.current = { ...opened.current, ...now }
    flushSync(() => setChanged(now))
    focusField(NOTICE_ID)
  }
  return { changed, showChanged, forgetChanged: () => setChanged(undefined) }
}

interface ChangedMeanwhileProps {
  /** Each field with what it says now, or without it when nobody touched it */
  texts: [label: string, text: string | undefined][]
}

/** What it says now goes next to what the person wrote, because saving again keeps only theirs */
export function ChangedMeanwhile({ texts }: ChangedMeanwhileProps) {
  const t = useTranslations('treatments.changedMeanwhile')
  const changed = texts.filter(([, text]) => text !== undefined)
  if (changed.length === 0) return null

  return (
    <section
      id={NOTICE_ID}
      role="alert"
      tabIndex={-1}
      className="mb-4 space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 outline-none dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-200"
    >
      <p className="font-semibold">{t('title')}</p>
      <dl className="space-y-2 [overflow-wrap:anywhere]">
        {changed.map(([label, text]) => (
          <div key={label}>
            <dt className="text-xs">{label}</dt>
            <dd className="whitespace-pre-wrap">{text || t('empty')}</dd>
          </div>
        ))}
      </dl>
      <p>{t('keep')}</p>
    </section>
  )
}
