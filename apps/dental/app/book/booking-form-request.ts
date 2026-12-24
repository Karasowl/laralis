/**
 * How the server knows that what arrives comes from the same form. It survives a reload, which is
 * what people do when there is no answer: if the request did arrive, the time they asked for would
 * be taken, by them, and the clinic would end up with two.
 */

interface KeptForm {
  id: string
  tries: number
}

const storageKey = (clinicId: string) => `laralis.booking-form.${clinicId}`

/** Some private windows refuse to keep anything. Then it lasts until the reload */
function read(clinicId: string): KeptForm | null {
  try {
    return JSON.parse(window.sessionStorage.getItem(storageKey(clinicId)) ?? 'null')
  } catch {
    return null
  }
}

export function startFormRequest(clinicId: string) {
  const kept = read(clinicId)
  // Missing in a browser that can not make one
  const id: string | undefined = kept?.id ?? crypto.randomUUID?.()
  let tries = kept?.tries ?? 0

  return {
    id,
    /** One that hung can arrive after the next one. The number says which was the last */
    nextTry(): number {
      tries += 1
      try {
        window.sessionStorage.setItem(storageKey(clinicId), JSON.stringify({ id, tries }))
      } catch {}
      return tries
    },
    /** Their request was saved, and they know it. What comes next is another one */
    finish(): void {
      try {
        window.sessionStorage.removeItem(storageKey(clinicId))
      } catch {}
    },
  }
}
