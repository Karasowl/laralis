import { PasswordCard } from './PasswordCard'
import { SessionsCard } from './SessionsCard'

export function SecuritySettingsClient() {
  return (
    <div className="space-y-6">
      <PasswordCard />
      <SessionsCard />
    </div>
  )
}
