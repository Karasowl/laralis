import { describe, expect, it } from 'vitest'
import { mergeRecipe, recipeChanges } from './recipe'

describe('mergeRecipe', () => {
  it('leaves one line for each supply, without the noise of adding fractions', () => {
    expect(mergeRecipe([{ supply_id: 'guantes', qty: 0.1 }, { supply_id: 'gasas', qty: 1 }, { supply_id: 'guantes', qty: 0.2 }]))
      .toEqual([{ supply_id: 'guantes', qty: 0.3 }, { supply_id: 'gasas', qty: 1 }])
  })
})

describe('recipeChanges', () => {
  const recipe = [{ supply_id: 'guantes', qty: 2 }, { supply_id: 'gasas', qty: 1 }]

  it('says what was added, changed and taken out', () => {
    expect(recipeChanges(recipe, [{ supply_id: 'guantes', qty: 3 }, { supply_id: 'anestesia', qty: 1 }])).toEqual([
      { supply_id: 'guantes', before: 2, now: 3 },
      { supply_id: 'gasas', before: 1, now: null },
      { supply_id: 'anestesia', before: null, now: 1 },
    ])
  })

  it('does not count the order of the lines, or a supply that comes in two of them', () => {
    expect(recipeChanges(recipe, [recipe[1], { supply_id: 'guantes', qty: 1.5 }, { supply_id: 'guantes', qty: 0.5 }])).toEqual([])
    expect(recipeChanges([], [])).toEqual([])
  })
})
