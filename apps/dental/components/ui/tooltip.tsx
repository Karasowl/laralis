"use client"

import * as React from "react"
import * as TooltipPrimitive from "@radix-ui/react-tooltip"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { touchArea } from "./touch-area"

const TooltipProvider = TooltipPrimitive.Provider

const TapContext = React.createContext<{ open: boolean; setOpen: (open: boolean) => void } | null>(null)

/** Radix opens it with a mouse or with the keyboard. With a finger, the "?" next to each number did nothing. */
function Tooltip({
  open: givenOpen,
  defaultOpen = false,
  onOpenChange,
  ...props
}: React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Root>) {
  const [ownOpen, setOwnOpen] = React.useState(defaultOpen)
  const open = givenOpen ?? ownOpen
  const setOpen = React.useCallback((next: boolean) => {
    setOwnOpen(next)
    onOpenChange?.(next)
  }, [onOpenChange])
  const tap = React.useMemo(() => ({ open, setOpen }), [open, setOpen])

  return (
    <TapContext.Provider value={tap}>
      <TooltipPrimitive.Root open={open} onOpenChange={setOpen} {...props} />
    </TapContext.Provider>
  )
}

const TooltipTrigger = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Trigger>
>(({ asChild, className, children, onPointerDown, onClick, ...props }, ref) => {
  const t = useTranslations("common")
  const tap = React.useContext(TapContext)
  const openWithTap = React.useRef(false)
  const onlyIcon = !asChild && !React.Children.toArray(children).some((child) => typeof child === "string")

  return (
    <TooltipPrimitive.Trigger
      ref={ref}
      asChild={asChild}
      // Its own button. Without a type it would send the form around it
      {...(asChild ? {} : { type: "button" as const })}
      {...(onlyIcon ? { "aria-label": t("moreInfo") } : {})}
      className={cn(!asChild && touchArea, className)}
      onPointerDown={(event) => {
        onPointerDown?.(event)
        // A second tap closes it
        openWithTap.current = event.pointerType === "touch" && !tap?.open
      }}
      onClick={(event) => {
        onClick?.(event)
        const goesSomewhere = event.currentTarget.closest("a[href]") !== null
        // After the click, because the click itself closes it
        if (openWithTap.current && !goesSomewhere) setTimeout(() => tap?.setOpen(true), 0)
        openWithTap.current = false
      }}
      {...props}
    >
      {children}
    </TooltipPrimitive.Trigger>
  )
})
TooltipTrigger.displayName = TooltipPrimitive.Trigger.displayName

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 4, ...props }, ref) => (
  // Outside of its container, or a card or menu that scrolls would cut it
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      collisionPadding={8}
      className={cn(
        "z-[90] max-w-[calc(100vw-1rem)] overflow-hidden rounded-md border bg-popover px-3 py-1.5 text-sm text-popover-foreground shadow-md animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 origin-[--radix-tooltip-content-transform-origin]",
        className
      )}
      {...props}
    />
  </TooltipPrimitive.Portal>
))
TooltipContent.displayName = TooltipPrimitive.Content.displayName

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
