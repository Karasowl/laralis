import { Shield } from 'lucide-react'
import { LegalPage } from '@/components/layouts/LegalPage'

const SECTIONS = [
  'introduction',
  'dataCollection',
  'dataUse',
  'dataStorage',
  'dataSharing',
  'userRights',
  'cookies',
  'dataRetention',
  'changes',
  'contact',
]

export default function PrivacyPage() {
  return <LegalPage namespace="privacy" icon={<Shield />} sections={SECTIONS} lastUpdated="2025-10-20" />
}
