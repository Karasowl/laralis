'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { CloseOnBack } from './close-on-back';
import { SheetHandle } from './sheet-handle';
import { useChangedInside, useOutsideGuard, useReturnFocus, useSharedRef } from './window-guards';

const MobileModal = DialogPrimitive.Root;

const MobileModalTrigger = DialogPrimitive.Trigger;

const MobileModalPortal = DialogPrimitive.Portal;

const MobileModalClose = DialogPrimitive.Close;

const MobileModalOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      // Above the mobile bottom nav, and at the height of any window so it covers the one behind. It leaves
      // with its own window: if it left before, opening it again would put it on top
      "fixed inset-0 z-[80] bg-black/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
  />
));
MobileModalOverlay.displayName = DialogPrimitive.Overlay.displayName;

const MobileModalContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    hideCloseButton?: boolean;
    /** From a window that also wants to know if something was written in it. */
    changes?: ReturnType<typeof useChangedInside>;
  }
>(({ className, children, hideCloseButton = false, changes, ...props }, forwardedRef) => {
  const t = useTranslations('common');
  const contentRef = React.useRef<HTMLDivElement | null>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const { rememberOpener, returnFocus } = useReturnFocus();
  const ownChanges = useChangedInside(contentRef);
  const { isChanged, watch } = changes ?? ownChanges;
  const guardOutside = useOutsideGuard(isChanged);

  const sharedRef = useSharedRef(contentRef, forwardedRef);

  return (
    <MobileModalPortal>
      <MobileModalOverlay />
      <DialogPrimitive.Content
        ref={sharedRef}
        className={cn(
          // Raise above overlay and any fixed bottom bars
          "fixed z-[80] flex w-full flex-col bg-background shadow-2xl outline-none transition ease-in-out data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:duration-500",
          // Mobile: sheet with rounded top corners
          "inset-x-0 bottom-0 max-h-[95dvh] rounded-t-[20px] border-t data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
          // Tablet and desktop: Centered modal
          "sm:inset-auto sm:left-[50%] sm:top-[50%] sm:max-h-[90dvh] sm:w-full sm:max-w-lg sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-2xl sm:border sm:data-[state=closed]:fade-out-0 sm:data-[state=open]:fade-in-0 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:zoom-in-95 sm:data-[state=closed]:slide-out-to-left-1/2 sm:data-[state=closed]:slide-out-to-top-[48%] sm:data-[state=open]:slide-in-from-left-1/2 sm:data-[state=open]:slide-in-from-top-[48%]",
          className
        )}
        // The window itself takes the focus: a screen reader announces it, the first Tab goes to the
        // first field, and the keyboard of the phone does not open on its own.
        // See: https://github.com/radix-ui/primitives/issues/922
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          rememberOpener();
          contentRef.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={returnFocus}
        onPointerDownOutside={guardOutside}
        onInteractOutside={guardOutside}
        {...watch}
        {...props}
      >
        {!hideCloseButton && (
          <>
            <CloseOnBack />
            <SheetHandle sheetRef={contentRef} onClose={() => closeRef.current?.click()} />
          </>
        )}

        {children}

        {!hideCloseButton && (
          <DialogPrimitive.Close
            ref={closeRef}
            className="absolute right-1.5 top-1.5 flex h-11 w-11 items-center justify-center rounded-full opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
            aria-label={t('close')}
          >
            <X className="h-5 w-5" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </MobileModalPortal>
  )
});
MobileModalContent.displayName = DialogPrimitive.Content.displayName;

const MobileModalHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      // Side padding leaves room for the close button next to long titles
      "flex flex-shrink-0 flex-col space-y-1.5 px-12 pb-2 pt-4 text-center sm:pl-6 sm:pr-14 sm:text-left",
      className
    )}
    {...props}
  />
);
MobileModalHeader.displayName = "MobileModalHeader";

const MobileModalFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex flex-shrink-0 flex-col-reverse gap-2 px-6 pb-6 pt-4 sm:flex-row sm:justify-end sm:space-x-2",
      className
    )}
    {...props}
  />
);
MobileModalFooter.displayName = "MobileModalFooter";

const MobileModalTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      "text-lg font-semibold leading-none tracking-tight",
      className
    )}
    {...props}
  />
));
MobileModalTitle.displayName = DialogPrimitive.Title.displayName;

const MobileModalDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
));
MobileModalDescription.displayName = DialogPrimitive.Description.displayName;

const MobileModalBody = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      // The scroll padding shows the whole field that takes the focus, with its label, and not only its first half
      "min-h-0 flex-1 scroll-py-14 overflow-y-auto overscroll-contain px-6 py-4",
      className
    )}
    {...props}
  />
);
MobileModalBody.displayName = "MobileModalBody";

export {
  MobileModal,
  MobileModalPortal,
  MobileModalOverlay,
  MobileModalClose,
  MobileModalTrigger,
  MobileModalContent,
  MobileModalHeader,
  MobileModalFooter,
  MobileModalTitle,
  MobileModalDescription,
  MobileModalBody,
};
