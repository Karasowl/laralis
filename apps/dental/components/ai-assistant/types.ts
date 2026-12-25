/** The clinic Lara works with, as the rest of the app has it selected */
export interface LaraClinic {
  id: string
  name: string
  workspace_id?: string
  currency?: string
  /** Format of the amounts, such as es-MX */
  locale?: string
}
