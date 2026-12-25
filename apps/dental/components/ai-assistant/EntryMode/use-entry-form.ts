'use client'

/** State of the record Lara is filling in, one field at a time. It outlives the window, so closing it loses nothing */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { mutate } from 'swr'
import type { SameNamePatient } from '@/app/api/patients/errors'
import { buildEntityContext, getEntityFields, validateEntityData, type EntityType } from '@/lib/ai/contexts/EntityContextBuilder'
import { entryRequest, type EntryData } from '@/lib/ai/entry/save'
import type { LaraClinic } from '../types'
import type { ValueFormat } from './use-value-format'

export interface EntryMessage {
  id: number
  role: 'user' | 'assistant'
  text: string
}

export type EntryStep = 'asking' | 'preview' | 'saving' | 'saved'

/** Answer of /api/ai/chat for one field */
interface Reading {
  response: string
  extracted_value: string | number | null
  display_value?: string
  detail?: Record<string, unknown>
  options?: string[]
  is_valid: boolean
  validation_error: string | null
}

let lastId = 0
const message = (role: EntryMessage['role'], text: string): EntryMessage => ({ id: ++lastId, role, text })

/** Saving the schedule replaces the whole record, and it also holds the monthly goal and the weekdays */
async function restOfSchedule(url: string): Promise<Record<string, unknown>> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`The schedule answered ${response.status}`)
  const { monthly_goal_cents = null, working_days_config } = (await response.json()).data ?? {}
  return { monthly_goal_cents, ...(working_days_config && { working_days_config }) }
}

/** Name of the message for each answer of the endpoints */
function rejection(status: number): string {
  if (status >= 500) return 'unknownSave'
  if (status === 401) return 'sessionEnded'
  if (status === 412) return 'notReady'
  return status === 409 ? 'duplicate' : status === 403 ? 'forbidden' : 'rejected'
}

export function useEntryForm(clinic: LaraClinic, format: ValueFormat['format']) {
  const t = useTranslations('aiAssistant.entry')
  const tEntities = useTranslations('aiAssistant.entities')
  const locale = useLocale()
  const router = useRouter()
  const [entity, setEntity] = useState<EntityType | null>(null)
  const [step, setStep] = useState<EntryStep>('asking')
  const [index, setIndex] = useState(0)
  const [data, setData] = useState<EntryData>({})
  const [messages, setMessages] = useState<EntryMessage[]>([])
  const [draft, setDraft] = useState('')
  const [reading, setReading] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  /** Who already has the name of this patient, until the person says whether it is somebody else */
  const [sameName, setSameName] = useState<SameNamePatient[] | null>(null)
  const request = useRef<AbortController | null>(null)
  // The state changes on the next render, and two quick taps arrive before it
  const busy = useRef(false)
  /** One for these answers. Changing any of them makes another record */
  const requestId = useRef<string>()

  useEffect(() => () => request.current?.abort(), [])

  const fields = entity ? getEntityFields(entity) : []
  const field = fields[index]
  const keep = (change: (current: EntryData) => EntryData) => {
    requestId.current = undefined
    setData(change)
  }
  const missing = fields.filter(({ name, required }) => required && !data[name])
  const label = (name: string) => t(`fields.${name}`)

  const say = (role: EntryMessage['role'], text: string) => setMessages((list) => [...list, message(role, text)])

  const begin = useCallback(
    (next: EntityType | null) => {
      request.current?.abort()
      busy.current = false
      requestId.current = undefined
      setEntity(next)
      setStep('asking')
      setIndex(0)
      setData({})
      setDraft('')
      setReading(false)
      setProblem(null)
      setSameName(null)
      setMessages(next ? [message('assistant', t('start', { entity: tEntities(next) }))] : [])
    },
    [t, tEntities]
  )
  const leave = useCallback(() => begin(null), [begin])

  const goTo = (position: number) => {
    setProblem(null)
    setIndex(position)
    setStep('asking')
  }

  const showPreview = () => {
    setProblem(null)
    setSameName(null)
    setStep('preview')
  }

  const next = () => (index + 1 < fields.length ? goTo(index + 1) : showPreview())

  const reason = ({ response, options, validation_error }: Reading) => {
    const explained = response || t(`problems.${validation_error}`)
    return options?.length ? `${explained} ${t('problems.options', { options: options.join(', ') })}` : explained
  }

  const answer = async (said: string) => {
    const text = said.trim()
    if (!entity || !text || busy.current) return
    busy.current = true
    const controller = new AbortController()
    request.current = controller
    // What could not be used goes back to the field, to correct it instead of writing it again
    const giveBack = () => setDraft((written) => written || text)
    setReading(true)
    setProblem(null)
    setDraft('')
    say('user', text)
    let failure = 'errors.networkError'
    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          userInput: text,
          mode: 'entry',
          clinicId: clinic.id,
          context: buildEntityContext(entity, field.name, undefined, locale),
        }),
      })
      if (response.status === 401) failure = 'problems.sessionEnded'
      if (!response.ok) throw new Error(`The reading answered ${response.status}`)
      const result: Reading = await response.json()
      if (controller.signal.aborted) return
      if (!result.is_valid) {
        say('assistant', reason(result))
        // A question or a "no tengo" has nothing to correct
        if (!['help', 'required'].includes(String(result.validation_error))) giveBack()
        return
      }
      if (result.extracted_value === null) {
        keep(({ [field.name]: _skipped, ...rest }) => rest)
        say('assistant', t('skipped', { field: label(field.name) }))
      } else {
        const entry = { value: result.extracted_value, label: result.display_value, detail: result.detail }
        // A treatment lasts what its service lasts, until the person says something else
        const minutes = field.name === 'service_id' ? Number(entry.detail?.est_minutes) : 0
        keep((current) => ({ ...current, ...(minutes > 0 && { minutes: { value: minutes } }), [field.name]: entry }))
        say('assistant', t('noted', { field: label(field.name), value: format(field, entry) }))
      }
      next()
    } catch (error) {
      if (controller.signal.aborted) return
      console.error('[Lara entry] Could not read the answer:', error)
      setProblem(t(failure))
      setMessages((list) => list.slice(0, -1))
      giveBack()
    } finally {
      if (!controller.signal.aborted) {
        busy.current = false
        setReading(false)
      }
    }
  }

  const send = async (answer?: { allow_same_name: true }) => {
    if (!entity || busy.current) return
    const plain = Object.fromEntries(Object.entries(data).map(([name, entry]) => [name, entry?.value]))
    const wrong = missing.length > 0 ? missing.map(({ name }) => name) : validateEntityData(entity, plain).errors
    if (wrong.length > 0) {
      setProblem(t('problems.incomplete', { fields: wrong.map(label).join(', ') }))
      return
    }
    busy.current = true
    setStep('saving')
    setProblem(null)
    const fail = (key: string | null) => {
      busy.current = false
      setStep('preview')
      setProblem(key && t(`problems.${key}`))
    }

    requestId.current ??= crypto.randomUUID?.()
    const { url, body } = entryRequest(entity, data, {
      clinicId: clinic.id,
      workspaceId: clinic.workspace_id,
      requestId: requestId.current,
    })
    Object.assign(body, answer)
    try {
      if (entity === 'timeSetting') Object.assign(body, await restOfSchedule(url))
    } catch (error) {
      console.error('[Lara entry] Could not read the schedule:', error)
      return fail('notSent')
    }
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        const refused = await response.json().catch(() => null)
        const others: SameNamePatient[] | null = refused?.data?.same_name ?? null
        setSameName(others)
        if (!others) console.error('[Lara entry] Not saved:', response.status, refused)
        return fail(others ? null : rejection(response.status))
      }
      busy.current = false
      setStep('saved')
      // The screens behind show the new record
      void mutate(() => true)
      router.refresh()
    } catch (error) {
      console.error('[Lara entry] No answer when saving:', error)
      // It may be saved: repeating it blindly could duplicate the record
      fail('unknownSave')
    }
  }

  return {
    entity,
    fields,
    field,
    index,
    data,
    messages,
    step,
    draft,
    reading,
    problem,
    sameName,
    missing,
    setDraft,
    setProblem,
    begin,
    leave,
    answer,
    next,
    goTo,
    showPreview,
    save: () => send(),
    saveAsAnother: () => send({ allow_same_name: true }),
  }
}

export type EntryForm = ReturnType<typeof useEntryForm>
