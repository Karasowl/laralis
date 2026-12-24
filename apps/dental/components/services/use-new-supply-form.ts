'use client'

import { useTranslations } from 'next-intl'
import { useForm, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { zSupplyForm } from '@/lib/zod'

// Same rules and messages as the supplies screen
const newSupplySchema = zSupplyForm.pick({ name: true, presentation: true, price_pesos: true, portions: true })

export type NewSupply = z.output<typeof newSupplySchema>
type TypedSupply = Record<keyof NewSupply, string>

export function useNewSupplyForm() {
  const t = useTranslations('services.wizard')
  return useForm<TypedSupply, unknown, NewSupply>({
    // The schema turns what was typed into numbers
    resolver: zodResolver(newSupplySchema) as unknown as Resolver<TypedSupply, unknown, NewSupply>,
    defaultValues: { name: '', presentation: t('default_presentation'), price_pesos: '', portions: '' },
  })
}

export type NewSupplyForm = ReturnType<typeof useNewSupplyForm>
