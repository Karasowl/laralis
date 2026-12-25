import { describe, expect, it } from 'vitest'
import { recipeChanges } from '@/components/pricing/recipe'
import { withChangesOfOthers } from './use-recipe-of-others'

const line = (supply_id: string, quantity: string) => ({ supply_id, quantity })
const opened = [{ supply_id: 'guantes', qty: 2 }, { supply_id: 'gasas', qty: 1 }]

describe('withChangesOfOthers', () => {
  it('keeps the gloves that were typed here and takes the anesthetic that the assistant added', () => {
    const changes = recipeChanges(opened, [...opened, { supply_id: 'anestesia', qty: 1 }])
    expect(withChangesOfOthers([line('guantes', '3'), line('gasas', '1')], changes))
      .toEqual([line('guantes', '3'), line('gasas', '1'), line('anestesia', '1')])
  })

  it('takes what the other person changed or took out when it was not touched here', () => {
    const changes = recipeChanges(opened, [{ supply_id: 'guantes', qty: 4 }])
    expect(withChangesOfOthers([line('guantes', '2'), line('gasas', '1'), line('algodon', '5')], changes))
      .toEqual([line('algodon', '5'), line('guantes', '4')])
  })

  it('leaves as it was typed a supply that both changed', () => {
    const changes = recipeChanges(opened, [{ supply_id: 'guantes', qty: 4 }])
    expect(withChangesOfOthers([line('guantes', '3'), line('gasas', '2')], changes)).toEqual([line('guantes', '3'), line('gasas', '2')])
    // Taken out here, so it does not come back by itself
    expect(withChangesOfOthers([line('gasas', '1')], recipeChanges(opened, [{ supply_id: 'guantes', qty: 4 }, opened[1]])))
      .toEqual([line('gasas', '1')])
  })

  it('leaves out the empty line of a recipe that had nothing', () => {
    expect(withChangesOfOthers([line('', '1')], recipeChanges([], [{ supply_id: 'anestesia', qty: 0.5 }]))).toEqual([line('anestesia', '0.5')])
  })
})
