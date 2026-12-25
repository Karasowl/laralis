'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { DeleteAccountSection } from '@/components/settings/DeleteAccountSection'
import { AppLayout } from '@/components/layouts/AppLayout'
import { DangerConfirmDialog } from '@/components/settings/DangerConfirmDialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/PageHeader'
import { useCurrentClinic } from '@/hooks/use-current-clinic'
import { usePermissions } from '@/hooks/use-permissions'

const DELETED_ITEMS = ['patients', 'treatments', 'expenses', 'services', 'supplies', 'costs_and_records', 'all_config'] as const

export default function ResetPage() {
  const t = useTranslations('settings.reset')
  const { currentClinic } = useCurrentClinic()
  const { can } = usePermissions()
  const [confirming, setConfirming] = useState(false)
  const clinicName = currentClinic?.name ?? ''

  const deleteAllData = async () => {
    if (!currentClinic) return
    try {
      const response = await fetch('/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The clinic on screen, not the one of the cookie: another tab may have changed it.
        body: JSON.stringify({ resetType: 'all_data', clinicId: currentClinic.id }),
      })
      if (!response.ok) {
        toast.error(t(response.status === 403 ? 'not_allowed' : 'delete_error'))
        return
      }
      toast.success(t('data_deleted_success'))
      // A full load, so no screen keeps showing what was deleted.
      window.location.assign('/setup')
    } catch {
      toast.error(t('delete_error'))
    } finally {
      setConfirming(false)
    }
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-4xl space-y-6 p-4 lg:p-8">
        <PageHeader title={t('title')} subtitle={t('subtitle')} backHref="/settings" />

        <Alert className="border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/20">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <AlertDescription className="text-amber-800 dark:text-amber-200">
            <strong>{t('warning')}:</strong> {t('warning_description')}
          </AlertDescription>
        </Alert>

        {can('export_import.import') && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trash2 className="h-5 w-5 shrink-0 text-destructive" />
                {t('delete_all_data_title')}
              </CardTitle>
              <CardDescription>{t('delete_all_data_description', { clinic: clinicName })}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4">
                <p className="mb-2 text-sm font-medium text-destructive">{t('data_will_be_deleted')}:</p>
                <ul className="space-y-1 text-sm text-muted-foreground">
                  {DELETED_ITEMS.map((item) => (
                    <li key={item}>• {t(`data_item_${item}`)}</li>
                  ))}
                </ul>
              </div>
              <p className="text-sm text-muted-foreground">{t('data_kept')}</p>

              <Button
                onClick={() => setConfirming(true)}
                disabled={!currentClinic}
                variant="destructive"
                className="w-full"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                {t('delete_all_data_button')}
              </Button>
            </CardContent>
          </Card>
        )}

        <DeleteAccountSection />

        <DangerConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={t('confirm_delete_all_data', { clinic: clinicName })}
          phrase={clinicName}
          confirmText={t('yes_delete')}
          onConfirm={deleteAllData}
        >
          <p>{t('confirm_delete_all_data_description', { clinic: clinicName })}</p>
          <p>{t('data_kept')}</p>
        </DangerConfirmDialog>
      </div>
    </AppLayout>
  )
}
