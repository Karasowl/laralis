/** What an action changes, as data. The card and the chat turn it into text in the person's language. */

export type ChangeValue =
  | { kind: 'money'; cents: number }
  | { kind: 'percent'; value: number }
  | { kind: 'number'; value: number }
  | { kind: 'date'; day: string }
  | { kind: 'text'; text: string }
  | { kind: 'discount'; type: string; value: number }
  /** One of the phrases under actions.notes */
  | { kind: 'note'; key: 'followsPrice' }

export type ChangeField =
  | 'price'
  | 'discount'
  | 'markup'
  | 'cost'
  | 'amount'
  | 'category'
  | 'description'
  | 'date'
  | 'work_days'
  | 'hours_per_day'
  | 'productivity'
  | 'effective_minutes'
  | 'cost_per_minute'

export interface ActionChange {
  field: ChangeField
  /** Name of the record, when the action touches several */
  label?: string
  before?: ChangeValue
  after: ChangeValue
  /** A consequence, not something the person asked to change */
  effect?: true
}

export interface ActionPreview {
  /** Name of the only record the action touches */
  subject?: string
  changes: ActionChange[]
}
