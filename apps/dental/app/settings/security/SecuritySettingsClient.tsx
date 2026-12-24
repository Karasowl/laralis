import { PasswordCard } from './PasswordCard'
import { SessionsCard } from './SessionsCard'
import { TwoStepCard } from './TwoStepCard'

export function SecuritySettingsClient() {
  return (
    <div className="space-y-6">
      <PasswordCard />
      <TwoStepCard />
      <SessionsCard />
    </div>
  )
}
