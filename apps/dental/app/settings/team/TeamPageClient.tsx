'use client'

import { useTranslations } from 'next-intl'
import { Building2, Mail, Shield, Users } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCurrentClinic } from '@/hooks/use-current-clinic'
import { usePermissions } from '@/hooks/use-permissions'
import { ClinicMembersTab } from './components/ClinicMembersTab'
import { CustomRolesTab } from './components/CustomRolesTab'
import { InvitationsTab } from './components/InvitationsTab'
import { SelfAccessPanel } from './components/SelfAccessPanel'
import { WorkspaceMembersTab } from './components/WorkspaceMembersTab'

const TABS = [
  { value: 'workspace', icon: Users, Content: WorkspaceMembersTab },
  { value: 'clinics', icon: Building2, Content: ClinicMembersTab },
  { value: 'invitations', icon: Mail, Content: InvitationsTab },
  { value: 'roles', icon: Shield, Content: CustomRolesTab },
] as const

export function TeamPageClient() {
  const t = useTranslations('team')
  const { loading, can, workspaceRole, clinicRole } = usePermissions()
  const { currentClinic } = useCurrentClinic()

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-64" />
      </div>
    )
  }

  if (!can('team.view')) {
    return (
      <SelfAccessPanel
        workspaceRole={workspaceRole}
        clinicRole={clinicRole}
        can={can}
        clinicName={currentClinic?.name ?? null}
      />
    )
  }

  return (
    <Tabs defaultValue="workspace" className="space-y-4">
      <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-4 lg:inline-grid lg:w-auto">
        {TABS.map(({ value, icon: Icon }) => (
          <TabsTrigger key={value} value={value} className="min-h-11 gap-2 px-2 sm:px-4">
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            {t(`tabs.${value}`)}
          </TabsTrigger>
        ))}
      </TabsList>
      {TABS.map(({ value, Content }) => (
        <TabsContent key={value} value={value}>
          <Content can={can} />
        </TabsContent>
      ))}
    </Tabs>
  )
}
