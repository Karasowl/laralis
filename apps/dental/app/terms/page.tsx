import { FileText } from 'lucide-react'
import { LegalPage } from '@/components/layouts/LegalPage'

const SECTIONS = [
  'acceptance',
  'description',
  'registration',
  'dataUsage',
  'privacy',
  'prohibitedUse',
  'liability',
  'modifications',
  'termination',
  'contact',
]

export default function TermsPage() {
  return <LegalPage namespace="terms" icon={<FileText />} sections={SECTIONS} lastUpdated="2026-12-24" />
}
