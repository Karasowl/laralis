'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  MobileModal,
  MobileModalContent,
  MobileModalHeader,
  MobileModalTitle,
  MobileModalDescription,
  MobileModalBody,
  MobileModalFooter,
  MobileModalTrigger,
} from '@/components/ui/mobile-modal';
import { goToFirstProblem, useChangedInside } from '@/components/ui/window-guards';
import { cn } from '@/lib/utils';

type MaxWidth = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

const maxWidthClasses: Record<MaxWidth, string> = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-xl',
  '2xl': 'sm:max-w-2xl',
  '3xl': 'sm:max-w-3xl',
};

/**
 * Each form explains its own rules, so the browser is only asked about what the form cannot see: a date
 * from the year 26, and something half typed ("1-2"), which arrives as an empty field.
 */
function findUnreadable(form: HTMLFormElement | null) {
  return Array.from(form?.querySelectorAll('input') ?? []).find(({ type, validity, willValidate }) =>
    willValidate && (type === 'date' ? !validity.valid : validity.badInput));
}

interface FormModalProps {
  // Modal state
  open: boolean;
  onOpenChange: (open: boolean) => void;

  // Header
  title: string;
  description?: string;

  // Trigger (optional - if not provided, control externally)
  trigger?: React.ReactNode;

  // Form
  children: React.ReactNode;
  onSubmit?: (e: React.FormEvent) => void | Promise<void>;

  // Footer actions
  cancelLabel?: string;
  submitLabel?: string;
  isSubmitting?: boolean;
  showFooter?: boolean;

  // Secondary action (e.g., "Save & Add Another")
  secondaryAction?: {
    label: string;
    onClick: (e: React.FormEvent) => void | Promise<void>;
  };

  // Styling
  maxWidth?: MaxWidth;
  className?: string;
  // Radix Dialog modal prop (blocks background scroll when true)
  modal?: boolean;
  /** False when the screen asks before throwing away what was written, or the person would be asked twice */
  asksToDiscard?: boolean;
}

export function FormModal({
  open,
  onOpenChange,
  title,
  description,
  trigger,
  children,
  onSubmit,
  cancelLabel,
  submitLabel,
  isSubmitting = false,
  showFooter = true,
  secondaryAction,
  maxWidth = 'lg',
  className,
  modal = true,
  asksToDiscard = true,
}: FormModalProps) {
  const t = useTranslations('common');
  // Track which button triggered the submit (for showing correct spinner)
  const [activeSubmit, setActiveSubmit] = React.useState<'primary' | 'secondary' | null>(null);
  const [answers, setAnswers] = React.useState(0);
  const [askingToDiscard, setAskingToDiscard] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const changes = useChangedInside(contentRef);
  const { isChanged, forget } = changes;
  const busy = isSubmitting || activeSubmit !== null;

  React.useEffect(() => {
    forget();
    setAskingToDiscard(false);
  }, [open, forget]);

  // Once the answer is on screen
  React.useEffect(() => {
    if (answers > 0) goToFirstProblem(formRef.current);
  }, [answers]);

  // X, Escape, the Back button and dragging the window can happen by accident. "Cancel" cannot.
  const handleOpenChange = (next: boolean) => {
    if (!next && asksToDiscard && isChanged() && !busy) setAskingToDiscard(true);
    else onOpenChange(next);
  };

  const submitWith = async (
    event: React.FormEvent,
    source: 'primary' | 'secondary',
    submit?: (event: React.FormEvent) => void | Promise<void>
  ) => {
    event.preventDefault();
    // This window can be open on top of another form. React sends the event to that form too,
    // and it would be saved without anybody asking for it.
    event.stopPropagation();
    if (!submit || busy) return;
    const wrong = findUnreadable(formRef.current);
    if (wrong) {
      wrong.reportValidity();
      return;
    }
    setActiveSubmit(source);
    try {
      await submit(event);
      // "Save and add another" leaves an empty form behind, unless a field was rejected.
      const rejected = formRef.current?.querySelector('[aria-invalid="true"]');
      if (source === 'secondary' && !rejected) forget();
    } finally {
      setActiveSubmit(null);
      setAnswers((count) => count + 1);
    }
  };

  const content = (
    <MobileModalContent
      ref={contentRef}
      changes={changes}
      className={cn(maxWidthClasses[maxWidth], className)}
      {...(description ? {} : { 'aria-describedby': undefined })}
    >
      <MobileModalHeader>
        <MobileModalTitle>{title}</MobileModalTitle>
        {description && <MobileModalDescription>{description}</MobileModalDescription>}
      </MobileModalHeader>

      {showFooter ? (
        <form
          ref={formRef}
          onSubmit={(event) => submitWith(event, 'primary', onSubmit)}
          // The browser would answer first, in its own language and only for a moment
          noValidate
          // On a short screen the buttons go after the last field: fixed below, they left no room to see what is typed
          className="flex min-h-0 flex-1 scroll-py-14 flex-col overscroll-contain short:overflow-y-auto"
        >
          <MobileModalBody className="short:flex-none short:overflow-visible">{children}</MobileModalBody>

          <MobileModalFooter className="border-t pt-4">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={busy}
              className="w-full sm:w-auto"
            >
              {cancelLabel || t('cancel')}
            </Button>
            {secondaryAction && (
              <Button
                type="button"
                variant="outline"
                onClick={(event) => submitWith(event, 'secondary', secondaryAction.onClick)}
                aria-disabled={busy}
                className="w-full aria-disabled:opacity-50 sm:w-auto"
              >
                {activeSubmit === 'secondary' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                <span>{secondaryAction.label}</span>
              </Button>
            )}
            {/* A disabled button would lose the keyboard, and after a failure it would start again from the first field */}
            <Button type="submit" aria-disabled={busy} className="w-full aria-disabled:opacity-50 sm:w-auto">
              {busy && activeSubmit !== 'secondary' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              <span>{submitLabel || t('save')}</span>
            </Button>
          </MobileModalFooter>
        </form>
      ) : (
        <MobileModalBody>{children}</MobileModalBody>
      )}

      <ConfirmDialog
        open={askingToDiscard}
        onOpenChange={setAskingToDiscard}
        title={t('discardChanges.title')}
        description={t('discardChanges.description')}
        confirmText={t('discardChanges.confirm')}
        cancelText={t('discardChanges.keep')}
        variant="warning"
        onConfirm={() => onOpenChange(false)}
      />
    </MobileModalContent>
  );

  return (
    <MobileModal open={open} onOpenChange={handleOpenChange} modal={modal}>
      {trigger && <MobileModalTrigger asChild>{trigger}</MobileModalTrigger>}
      {content}
    </MobileModal>
  );
}

// Convenience wrapper for simple dialogs without forms
interface SimpleModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  trigger?: React.ReactNode;
  maxWidth?: MaxWidth;
  className?: string;
  /** False for a window with nothing behind it: no X, and Back leaves the page. */
  canClose?: boolean;
}

export function SimpleModal({
  open,
  onOpenChange,
  title,
  description,
  children,
  trigger,
  maxWidth = 'lg',
  className,
  canClose = true,
}: SimpleModalProps) {
  return (
    <MobileModal open={open} onOpenChange={onOpenChange}>
      {trigger && <MobileModalTrigger asChild>{trigger}</MobileModalTrigger>}
      <MobileModalContent
        className={cn(maxWidthClasses[maxWidth], className)}
        hideCloseButton={!canClose}
        {...(description ? {} : { 'aria-describedby': undefined })}
      >
        <MobileModalHeader>
          <MobileModalTitle>{title}</MobileModalTitle>
          {description && <MobileModalDescription>{description}</MobileModalDescription>}
        </MobileModalHeader>
        <MobileModalBody>{children}</MobileModalBody>
      </MobileModalContent>
    </MobileModal>
  );
}
