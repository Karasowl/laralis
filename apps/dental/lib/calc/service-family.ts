/** Keep the spelling the clinic chose, allowing incidental spacing and equivalent Unicode input. */
export function normalizeFamilyName(name?: string | null): string | null {
  return typeof name === 'string' ? name.normalize('NFC').trim().replace(/\s+/g, ' ') || null : null
}

/** A family must not collide with a service that happens to have its name. */
export function familyKey(name?: string | null): string | null {
  const normalized = normalizeFamilyName(name)
  return normalized ? `family:${normalized.toLowerCase()}` : null
}
