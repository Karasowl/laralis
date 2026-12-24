import { z, type ZodErrorMap, type ZodIssueOptionalMessage } from 'zod'

/** Over this, saying the limit does not help: it is only the largest number that can be stored. */
const LARGE = 1e9

/** Texts inside "validation". */
type Translate = (key: string, values?: Record<string, string | number>) => string

function messageFor(issue: ZodIssueOptionalMessage, t: Translate): string {
  switch (issue.code) {
    case 'invalid_type':
      if (issue.received === 'undefined' || issue.received === 'null') return t('required')
      if (issue.expected === 'integer') return t('integer')
      return t(issue.expected === 'number' ? 'number' : 'invalid')

    case 'too_small': {
      const min = Number(issue.minimum)
      if (issue.type === 'string') return min <= 1 ? t('required') : t('minLength', { min })
      if (issue.type === 'array') return t('minItems', { min })
      return issue.inclusive ? t('min', { min }) : t('greaterThan', { min })
    }

    case 'too_big': {
      const max = Number(issue.maximum)
      if (issue.type === 'string') return t('maxLength', { max })
      if (max > LARGE) return t('tooLarge')
      return issue.inclusive ? t('max', { max }) : t('lessThan', { max })
    }

    case 'not_multiple_of':
      return t('multipleOf', { value: Number(issue.multipleOf) })

    case 'invalid_string':
      return t(issue.validation === 'email' ? 'email' : 'invalid')

    case 'invalid_date':
      return t('date')

    default:
      return t('invalid')
  }
}

/** What a form says when a value is not accepted, for every schema that does not bring its own text. */
export function createZodMessages(t: Translate): ZodErrorMap {
  return (issue) => ({ message: messageFor(issue, t) })
}

export const applyZodMessages = (t: Translate) => z.setErrorMap(createZodMessages(t))
