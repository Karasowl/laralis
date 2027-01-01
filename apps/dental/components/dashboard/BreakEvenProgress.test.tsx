import { act, fireEvent, render, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RealTexts } from '@/tests/helpers/real-texts'
import { BreakEvenProgress } from './BreakEvenProgress'

// What people read is what is checked
vi.unmock('next-intl')
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ currentClinic: null }) }))

const saveSettings = vi.fn<(changes: { monthly_goal_cents: number | null }) => Promise<boolean>>(async () => true)
const stored = { goal: null as number | null }
vi.mock('@/hooks/use-time-settings', () => ({
  useTimeSettings: () => {
    const [loading, setLoading] = useState(true)
    useEffect(() => setLoading(false), [])
    return { settings: { monthly_goal_cents: stored.goal }, hasRecord: true, loading, error: null, saveSettings }
  },
}))

interface Month {
  income: number
  daysLeft?: number
  goal?: number | null
  canEdit?: boolean
}

function Panel({ income, daysLeft = 9, goal = null, canEdit = true }: Month) {
  const [goalCents, setGoalCents] = useState(goal)
  return (
    <RealTexts>
      <BreakEvenProgress
        clinicId="clinic"
        breakEvenCents={7_500_000}
        suggestedTargetCents={7_500_000}
        monthlyGoalCents={goalCents}
        currentRevenueCents={income}
        actualDaysWorked={26 - daysLeft}
        totalWorkDaysInPeriod={26}
        remainingWorkingDays={daysLeft}
        onGoalSaved={canEdit ? setGoalCents : undefined}
      />
    </RealTexts>
  )
}

const show = (month: Month) => render(<Panel {...month} />)
const read = () => document.body.textContent?.replace(/\s+/g, ' ') ?? ''
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Expandir' }))

beforeEach(() => {
  saveSettings.mockClear()
  stored.goal = null
})

describe('BreakEvenProgress without opening it', () => {
  it('invents no goal: it measures against the costs and offers to set one', () => {
    show({ income: 3_000_000 })
    expect(read()).toContain('Todavía no pones una meta. El 100% cubre los costos previstos, sin ganancia adicional.')
    expect(read()).toContain('$30,000.00 / $75,000.00')
    expect(screen.getByRole('button', { name: 'Poner mi meta' })).toBeTruthy()
    expect(read()).not.toContain('La pusiste tú')
  })

  it('says who set the goal that was already saved, and keeps it as it was', () => {
    show({ income: 6_000_000, goal: 12_000_000 })
    expect(read()).toContain('La pusiste tú')
    expect(read()).toContain('$60,000.00 / $120,000.00')
    expect(screen.getByRole('button', { name: 'Cambiar mi meta' })).toBeTruthy()
  })

  it('does not alarm a month that already paid its costs', () => {
    show({ income: 7_750_000, goal: 20_000_000 })
    expect(read()).toContain('Ya cubriste los costos previstos. Te faltan $122,500.00 para la meta de cobros.')
    expect(read()).not.toContain('Vas atrasado')
    expect(read()).not.toContain('Urgente')
  })

  it('says that a late month will not make it', async () => {
    show({ income: 2_000_000, goal: 9_000_000 })
    fireEvent.click(screen.getByRole('button', { name: 'Vas atrasado' }))
    const help = await screen.findByRole('dialog', { name: 'Vas atrasado' })
    expect(help.textContent).toBe('A este paso no llegas a la meta este mes.')
  })

  it('speaks of the costs, not of a goal, in a month without one', () => {
    show({ income: 8_000_000 })
    expect(read()).toContain('Costos cubiertos')
    expect(read()).not.toContain('Meta alcanzada')
  })

  it('explains why a goal under the costs is not used', () => {
    show({ income: 3_000_000, goal: 4_000_000 })
    expect(read()).toContain('La meta que pusiste es de $40,000.00 y no cubre tus costos.')
    expect(read()).toContain('$30,000.00 / $75,000.00')
  })

  it('does not tell who cannot change the goal that they set it', () => {
    show({ income: 6_000_000, goal: 12_000_000, canEdit: false })
    expect(read()).toContain('La puso tu clínica')
    expect(screen.queryByRole('button', { name: /mi meta/ })).toBeNull()
  })

  it('goes back to the costs when the goal is set and then removed', async () => {
    show({ income: 3_000_000 })
    const save = async (button: string, typed: string) => {
      fireEvent.click(screen.getByRole('button', { name: button }))
      fireEvent.change(await screen.findByLabelText('Mi meta'), { target: { value: typed } })
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })) })
    }
    await save('Poner mi meta', '100000')
    await screen.findByText('La pusiste tú')
    expect(read()).toContain('$30,000.00 / $100,000.00')

    stored.goal = 10_000_000
    await save('Cambiar mi meta', '')
    await screen.findByText(/Todavía no pones una meta/)
    expect(read()).toContain('$30,000.00 / $75,000.00')
    expect(saveSettings.mock.calls).toEqual([[{ monthly_goal_cents: 10_000_000 }], [{ monthly_goal_cents: null }]])
  })
})

describe('BreakEvenProgress opened', () => {
  it('says what is missing for each thing and how much to collect per day', () => {
    show({ income: 5_000_000, goal: 9_500_000, daysLeft: 2 })
    open()
    expect(screen.getByText('Te falta para no perder').parentElement?.textContent).toContain('$25,000.00')
    expect(screen.getByText('Te falta para la meta').parentElement?.textContent).toContain('$45,000.00')
    expect(read()).toContain('Para llegar a la meta este mes necesitas cobrar más por día')
    expect(read()).toContain('Necesitas cobrar $22,500.00 por día en los 2 días laborales que quedan')
  })

  it.each([['some income', 5_500_000, '$20,000.00'], ['no income', 0, '$75,000.00']])(
    'does not ask for a faster pace when no day is left, with %s',
    (_, income, gap) => {
      show({ income, daysLeft: 0 })
      open()
      expect(read()).toContain(`Ya no quedan días laborales este mes y faltan ${gap} para cubrir tus costos`)
      for (const text of ['más por día', 'Sin ingresos registrados', 'de aquí en adelante']) {
        expect(read()).not.toContain(text)
      }
    }
  )

  it('does not ask for more effort in the help of the state when no day is left', async () => {
    show({ income: 5_500_000, daysLeft: 0 })
    fireEvent.click(screen.getByRole('button', { name: 'Vas atrasado' }))
    const help = await screen.findByRole('dialog', { name: 'Vas atrasado' })
    expect(help.textContent).toBe('Ya no quedan días laborales este mes y faltan $20,000.00 para cubrir tus costos')
  })

  it('does not say that the goal was exceeded when it was met exactly', () => {
    show({ income: 9_000_000, goal: 9_000_000 })
    open()
    expect(read()).toContain('Cobraste justo lo que pusiste de meta')
  })
})
