'use client'

import { useTranslations } from 'next-intl'

export const NOTICE_ID = 'changed-meanwhile'

interface ChangedMeanwhileProps {
  /** Whose it is now, when somebody else corrected that */
  patient?: string
  /** Each text with what it says now, or without it when nobody touched it */
  texts: [label: string, text: string | undefined][]
}

/** What it says now goes next to what the person wrote, because saving again keeps only theirs */
export function ChangedMeanwhile({ patient, texts }: ChangedMeanwhileProps) {
  const t = useTranslations('treatments.changedMeanwhile')
  const changedTexts = texts.filter(([, text]) => text !== undefined)
  const changed = patient ? [[t('patient'), patient], ...changedTexts] : changedTexts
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
      {patient && <p>{t('checkPatient')}</p>}
      {changedTexts.length > 0 && <p>{t('keep')}</p>}
    </section>
  )
}
