import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'
import { getClinicRolePermissions, getWorkspaceRolePermissions } from '@/lib/permissions/role-templates'
import messages from '@/messages/es.json'

const { team } = vi.hoisted(() => ({ team: { members: [] as object[] } }))
vi.mock('@/contexts/workspace-context', () => ({ useWorkspace: () => ({ user: { id: 'owner' } }) }))
vi.mock('@/hooks/use-current-clinic', () => ({ useCurrentClinic: () => ({ currentClinic: { id: 'norte', name: 'Clínica Norte' } }) }))
vi.mock('@/hooks/use-clinic-members', () => ({ useClinicMembers: () => ({ members: team.members, loading: false, failed: false }) }))
vi.mock('./InviteMemberModal', () => ({ InviteMemberModal: () => null }))

import { ClinicMembersTab } from './ClinicMembersTab'

// The shared setup mocks next-intl. Here the real texts are under test.
vi.unmock('next-intl')

const inSpanish = ({ children }: { children: ReactNode }) => (
  <NextIntlClientProvider locale="es" messages={messages as unknown as AbstractIntlMessages} timeZone="America/Mexico_City">
    {children}
  </NextIntlClientProvider>
)

describe('ClinicMembersTab', () => {
  it('explains the role of one clinic, with people in it and with nobody', () => {
    const hint = 'Todos entran con el rol que tienen en el equipo. Aquí puedes darle a alguien un rol distinto solo para esta clínica.'
    const { rerender } = render(<ClinicMembersTab can={() => true} />, { wrapper: inSpanish })
    screen.getByText(hint)
    screen.getByText('Nadie tiene un rol distinto en esta clínica')
    team.members = [{ id: 'm1', user_id: 'u1', email: 'ana@laralis.test', full_name: 'Ana', role: 'assistant', workspace_role: 'editor' }]
    rerender(<ClinicMembersTab can={() => true} />)
    screen.getByText(hint)
    screen.getByText('En el equipo: Editor')
  })
})

describe('what each role says that it can do', () => {
  const { clinic, workspace } = messages.team.roleHints
  const may = getClinicRolePermissions

  it('is what its permissions allow', () => {
    expect(clinic.admin).toContain('borra pacientes y citas, cobra, cambia la configuración, invita y descarga los datos')
    for (const permission of ['patients.delete', 'treatments.delete', 'treatments.mark_paid', 'settings.edit', 'team.invite', 'export_import.export'] as const) {
      expect(may('admin')[permission], permission).toBe(true)
    }
    expect(clinic.doctor).toBe('Registra, cambia y borra pacientes y tratamientos, y hace recetas. No cobra ni ve gastos.')
    for (const permission of ['patients.delete', 'treatments.delete', 'prescriptions.create'] as const) expect(may('doctor')[permission], permission).toBe(true)
    expect(clinic.assistant).toContain('No cambia citas ya hechas')
    expect(may('assistant')).toMatchObject({ 'patients.create': true, 'treatments.create': true, 'treatments.edit': false })
    expect(workspace.editor).toBe('Registra y cambia pacientes y tratamientos. No cobra ni ve gastos.')
    expect(getWorkspaceRolePermissions('editor')).toMatchObject({ 'treatments.edit': true, 'treatments.mark_paid': false, 'expenses.view': false })
    // What a clinic role says nothing about comes from the role in the team, and none of those sees them either
    for (const role of ['admin', 'doctor', 'assistant'] as const) {
      for (const permission of ['expenses.view', 'financial_reports.view'] as const) {
        expect(may(role)[permission] ?? getWorkspaceRolePermissions('admin')[permission], `${role} ${permission}`).toBe(false)
      }
    }
    for (const role of ['doctor', 'assistant'] as const) expect(may(role)['treatments.mark_paid'], role).toBe(false)
  })

  it('has the same names in the invitation as in the team', () => {
    expect(messages.invite.roles).toEqual(messages.team.roles)
  })
})
