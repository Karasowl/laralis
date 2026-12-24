// @vitest-environment node
/** A tab stays in its own clinic by asking for it, while the cookie has the one of another tab. */
import { beforeEach, describe, expect, it } from 'vitest'
import { ANA, CENTRO, LUIS, NORTE, SUR, app, call, type Row } from '@/tests/helpers/in-memory-app'
import { GET } from './route'

const ask = async (clinicId?: string): Promise<Row> =>
  (await call(GET, `/api/permissions/session${clinicId ? `?clinicId=${clinicId}` : ''}`)).body
const names = (rows: Row[]) => rows.map((row) => row.name)

beforeEach(() => app.reset())

describe('the session of a tab', () => {
  it('is for the clinic that it asks for, and the cookie stays as it was', async () => {
    await app.signIn(ANA, CENTRO)
    expect((await ask()).access.clinicId).toBe(CENTRO)

    const own = await ask(NORTE)
    expect(own).toMatchObject({ user: { id: ANA }, access: { clinicId: NORTE, workspaceId: 'workspace-ana' } })
    expect(names(own.clinics)).toEqual(['Centro', 'Norte'])
    expect(app.cookies.get('clinicId')).toBe(CENTRO)
  })

  it('never opens the clinic of somebody else', async () => {
    await app.signIn(LUIS, SUR)
    const refused = await ask(NORTE)
    expect(refused.access).toBeNull()
    expect(names(refused.clinics)).toEqual(['Sur'])
    expect((await ask()).access.clinicId).toBe(SUR)
  })
})
