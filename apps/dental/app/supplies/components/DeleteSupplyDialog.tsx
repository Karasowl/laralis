'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type { Supply } from '@/lib/types';

const TIME_TO_READ_MS = 20_000;

interface DeleteSupplyDialogProps {
  open: boolean;
  supply: Supply | null;
  onClose: () => void;
  /** Also when it failed, because the supply may be gone and only the answer got lost */
  onFinished: () => void;
}

export function DeleteSupplyDialog({ open, supply, onClose, onFinished }: DeleteSupplyDialogProps) {
  const t = useTranslations();

  const remove = async () => {
    // The second click of a double click also arrives, while the dialog closes
    if (!open || !supply) return;
    const response = await fetch(`/api/supplies/${supply.id}?clinicId=${supply.clinic_id ?? ''}`, {
      method: 'DELETE',
      credentials: 'include',
    }).catch(() => null);
    onFinished();
    if (response?.ok) {
      toast.success(t('common.deleteSuccess', { entity: t('supplies.entity') }));
      return;
    }
    const answer = await response?.json().catch(() => null);
    // The answer names the services that use the supply, and that takes longer to read than any other notice
    toast.error(answer?.message ?? t('supplies.errors.unexpected'), { duration: TIME_TO_READ_MS });
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => { if (!next) onClose(); }}
      title={t('supplies.deleteTitle')}
      description={t('supplies.deleteConfirm', { name: supply?.name ?? '' })}
      onConfirm={remove}
      confirmText={t('common.delete')}
      cancelText={t('common.cancel')}
      variant="destructive"
    />
  );
}
