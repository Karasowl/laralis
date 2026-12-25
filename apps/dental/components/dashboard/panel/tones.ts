export type Tone = 'good' | 'info' | 'warning' | 'bad' | 'neutral'

/** Soft badges that stay readable in light and dark. */
export const BADGE_TONES: Record<Tone, string> = {
  good: 'border-transparent bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  info: 'border-transparent bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
  warning: 'border-transparent bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300',
  bad: 'border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
  neutral: 'border-transparent bg-muted text-foreground',
}

export const TEXT_TONES: Record<Tone, string> = {
  good: 'text-emerald-700 dark:text-emerald-400',
  info: 'text-blue-700 dark:text-blue-400',
  warning: 'text-amber-700 dark:text-amber-400',
  bad: 'text-red-700 dark:text-red-400',
  neutral: 'text-foreground',
}

/** Boxes with a message inside a card. */
export const NOTE_TONES: Record<Exclude<Tone, 'neutral'>, string> = {
  good: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100',
  info: 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-100',
  warning: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100',
  bad: 'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-100',
}

/** Return on investment, with the same limits in the table and in the chart. */
export function roiTone(roi: number | null): Tone {
  if (roi === null) return 'neutral'
  if (roi >= 200) return 'good'
  if (roi >= 100) return 'info'
  if (roi >= 0) return 'warning'
  return 'bad'
}
