'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, RotateCcw, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { CustomRoleInput } from '@/hooks/use-custom-roles'
import { usePermissions } from '@/hooks/use-permissions'
import type { TeamResult } from '@/hooks/use-team-resource'
import type { CustomRoleTemplate, PermissionMap, Role, RoleScope } from '@/lib/permissions/types'
import { ROLES } from './AccessFields'
import { PermissionMatrix } from './PermissionMatrix'

interface CustomRoleModalProps {
  role: CustomRoleTemplate | null
  defaultScope: RoleScope
  onSave: (values: CustomRoleInput, scope: RoleScope) => Promise<TeamResult>
  onClose: () => void
}

/** Creates or changes a custom role. Mount it with a key, so each role starts with its own data. */
export function CustomRoleModal({ role, defaultScope, onSave, onClose }: CustomRoleModalProps) {
  const t = useTranslations('team')
  const { can, loading } = usePermissions()
  const [name, setName] = useState(role?.name ?? '')
  const [nameError, setNameError] = useState(false)
  const [description, setDescription] = useState(role?.description ?? '')
  const [scope, setScope] = useState<RoleScope>(role?.scope ?? defaultScope)
  const [baseRole, setBaseRole] = useState<Role | null>(role ? role.base_role : defaultScope === 'clinic' ? 'assistant' : 'editor')
  const [permissions, setPermissions] = useState<PermissionMap | null>(role?.permissions ?? null)
  const [saving, setSaving] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (name.trim().length < 2) {
      setNameError(true)
      document.getElementById('role-name')?.focus()
      return
    }
    setSaving(true)
    const result = await onSave(
      { name: name.trim(), description: description.trim() || null, base_role: baseRole, permissions },
      scope
    )
    setSaving(false)
    if (!result.success) {
      toast.error(result.error)
      return
    }
    toast.success(t('customRoles.saveSuccess'))
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[85dvh] max-w-[95vw] overflow-y-auto p-4 sm:max-w-3xl sm:p-6">
        <DialogHeader>
          <DialogTitle>{t(role ? 'customRoles.editTitle' : 'customRoles.createTitle')}</DialogTitle>
          <DialogDescription>{t(role ? 'customRoles.editDescription' : 'customRoles.description')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} noValidate className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="role-name">{t('customRoles.name')}</Label>
            <Input
              id="role-name"
              value={name}
              maxLength={80}
              onChange={(event) => {
                setName(event.target.value)
                setNameError(false)
              }}
              aria-invalid={nameError}
              aria-describedby={nameError ? 'role-name-error' : undefined}
              className={nameError ? 'border-destructive' : ''}
            />
            {nameError && (
              <p id="role-name-error" className="text-sm text-destructive">
                {t('customRoles.invalidName')}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="role-description">{t('customRoles.descriptionLabel')}</Label>
            <Textarea
              id="role-description"
              rows={3}
              maxLength={500}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="role-scope">{t('customRoles.scopeLabel')}</Label>
              <Select
                value={scope}
                onValueChange={(value) => {
                  setScope(value as RoleScope)
                  setBaseRole(value === 'clinic' ? 'assistant' : 'editor')
                }}
                disabled={Boolean(role)}
              >
                <SelectTrigger id="role-scope">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="workspace">{t('customRoles.scopeWorkspace')}</SelectItem>
                  <SelectItem value="clinic">{t('customRoles.scopeClinic')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="role-base">{t('customRoles.baseRole')}</Label>
              <Select
                value={baseRole ?? 'none'}
                onValueChange={(value) => setBaseRole(value === 'none' ? null : (value as Role))}
              >
                <SelectTrigger id="role-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('customRoles.baseRoleNone')}</SelectItem>
                  {ROLES[scope].map((option) => (
                    <SelectItem key={option} value={option}>
                      {t(`roles.${option}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <fieldset className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-sm font-medium">{t('customRoles.permissions')}</legend>
              <Button type="button" variant="ghost" onClick={() => setPermissions(null)} disabled={!permissions} className="px-3">
                <RotateCcw className="mr-2 h-4 w-4" aria-hidden />
                {t('customRoles.resetPermissions')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t('permissions.customizeHint')}</p>
            <PermissionMatrix
              baseRole={baseRole}
              scope={scope}
              overrides={permissions}
              onChange={setPermissions}
              canGrant={(permission) => loading || can(permission)}
            />
          </fieldset>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Save className="mr-2 h-4 w-4" aria-hidden />
              )}
              <span>{t('common.save')}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
