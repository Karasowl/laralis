import { HelpTip } from '@/components/dashboard/panel/HelpTip'

export function SectionTitle({ title, help }: { title: string; help: string }) {
  return (
    <div className="flex items-center gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <HelpTip label={title}>{help}</HelpTip>
    </div>
  )
}
