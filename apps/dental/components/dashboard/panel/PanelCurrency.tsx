'use client'

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useLocale } from 'next-intl'
import { useWorkspace } from '@/contexts/workspace-context'
import type { Clinic } from '@/lib/types'
import { formatPanelAxis, formatPanelMoney, formatPanelPercent, panelAxisWidth, type MoneyFormat } from './panel-money'
import { usePanelQuery } from './use-panel-query'

const DEFAULT_FORMAT: MoneyFormat = { currency: 'MXN', locale: 'es-MX' }

const PanelCurrencyContext = createContext<MoneyFormat>(DEFAULT_FORMAT)

/**
 * Asks for the clinic currency once for the whole screen, so every card shows the
 * same one. The clinic in memory may still have the currency it had before
 * changing it in the settings, so it only counts until the answer arrives.
 */
export function PanelCurrencyProvider({ children }: { children: ReactNode }) {
  const { currentClinic } = useWorkspace()
  const { data } = usePanelQuery<{ data: Clinic[] }>(currentClinic ? '/api/clinics' : null, { hasNoCard: true })
  const fresh = data?.data?.find((clinic) => clinic.id === currentClinic?.id)
  const clinic: Partial<Clinic> | null = fresh ?? currentClinic
  const currency = clinic?.currency || DEFAULT_FORMAT.currency
  const locale = clinic?.locale || DEFAULT_FORMAT.locale
  const value = useMemo(() => ({ currency, locale }), [currency, locale])

  return <PanelCurrencyContext.Provider value={value}>{children}</PanelCurrencyContext.Provider>
}

export function usePanelCurrency() {
  const format = useContext(PanelCurrencyContext)
  const uiLocale = useLocale()

  return useMemo(() => ({
    format: (cents: number) => formatPanelMoney(cents, format),
    formatCompact: (cents: number) => formatPanelAxis(cents, uiLocale, format),
    formatPercent: (value: number, digits = 0) => formatPanelPercent(value, digits, format),
    axisWidth: panelAxisWidth(format),
  }), [format, uiLocale])
}
