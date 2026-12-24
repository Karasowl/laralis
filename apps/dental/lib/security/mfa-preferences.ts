import { readUserSetting, writeUserSetting } from './user-settings'

export interface MfaPreferences {
  two_factor?: {
    enabled?: boolean
    secret?: string
    recoveryCodes?: string[]
    verifiedAt?: string | null
    disabledAt?: string | null
  }
  /** A setup that still waits for its first code. The active one, if any, keeps working. */
  two_factor_pending?: { secret: string; createdAt: string } | null
  [key: string]: unknown
}

const KEY = 'security'

export const loadMfaPreferences = async (userId: string) => ((await readUserSetting(userId, KEY)) ?? {}) as MfaPreferences

export const saveMfaPreferences = (userId: string, preferences: MfaPreferences) => writeUserSetting(userId, KEY, preferences)
