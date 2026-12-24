import { describe, expect, it } from 'vitest'
import { conversationName, searchConversations, type InboxConversation } from './types'

const conversation = (change: Partial<InboxConversation>) =>
  ({ id: '1', contact_address: 'whatsapp:+525512345678', contact_name: null, ...change }) as InboxConversation

describe('conversations of the inbox', () => {
  it('are called as the clinic knows the person', () => {
    const lead = { full_name: 'Eva', id: 'l', phone: null, email: null, status: 'new' }
    expect(conversationName(conversation({}))).toBe('+525512345678')
    expect(conversationName(conversation({ contact_name: 'evita99', leads: lead }))).toBe('Eva')
    expect(conversationName(conversation({ leads: lead, patients: { id: 'p', first_name: 'Eva', last_name: 'Ruiz' } }))).toBe('Eva Ruiz')
  })

  it('are found without accents and by the digits of the phone', () => {
    const list = [conversation({ id: 'a', contact_name: 'José Núñez' }), conversation({ id: 'b', contact_address: '+15550001111' })]
    const found = (text: string) => searchConversations(list, text).map((row) => row.id)
    expect(found('jose nunez')).toEqual(['a'])
    expect(found('55 1234')).toEqual(['a'])
    expect(found('0001111')).toEqual(['b'])
    expect(found('  ')).toEqual(['a', 'b'])
  })
})
