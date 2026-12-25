import { expect, it } from 'vitest'
import { spentPeriod } from './spent-period'

const TODAY = '2026-03-20'
it.each([
  [{}, 'es', 'always', '', ''],
  [{ start_date: '2026-03-01', end_date: '2026-03-31' }, 'es', 'between', '1', '31 de marzo'],
  [{ start_date: '2026-03-01', end_date: '2026-03-31' }, 'en', 'between', 'March 1', 'March 31'],
  [{ start_date: '2026-01-15', end_date: '2026-03-03' }, 'es', 'between', '15 de enero', '3 de marzo'],
  [{ start_date: '2025-03-01', end_date: '2025-03-31' }, 'es', 'between', '1', '31 de marzo de 2025'],
  [{ start_date: '2025-12-01', end_date: '2026-01-31' }, 'es', 'between', '1 de diciembre de 2025', '31 de enero de 2026'],
  [{ start_date: '2026-03-05', end_date: '2026-03-05' }, 'es', 'oneDay', '5 de marzo', ''],
  [{ start_date: '2026-03-05' }, 'es', 'since', '5 de marzo', ''],
  [{ end_date: '2025-03-05' }, 'en', 'until', '', 'March 5, 2025'],
  // It comes from an address that somebody wrote
  [{ start_date: 'ayer' }, 'es', 'since', 'ayer', ''],
])('writes the days of the total: %j in %s', (dates, locale, key, from, to) => {
  expect(spentPeriod(dates, locale, TODAY)).toEqual({ key, days: { from, to } })
})
