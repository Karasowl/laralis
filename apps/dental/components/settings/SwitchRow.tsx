import type { ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

interface SwitchRowProps {
  id: string
  label: string
  description?: string
  icon?: ReactNode
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}

/** A setting that is on or off. The whole row changes it, so it is easy to touch. */
export function SwitchRow({ id, label, description, icon, checked, onCheckedChange }: SwitchRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/30 px-4">
      <Label htmlFor={id} className="flex min-h-11 flex-1 cursor-pointer items-start gap-3 py-3">
        {icon && <span className="mt-0.5 text-muted-foreground">{icon}</span>}
        <span className="space-y-1">
          <span className="block text-sm font-medium">{label}</span>
          {description && <span className="block text-xs font-normal text-muted-foreground">{description}</span>}
        </span>
      </Label>
      <Switch id={id} aria-label={label} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}
