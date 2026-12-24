'use client'

import { SimpleModal } from '@/components/ui/form-modal'
import { Progress } from '@/components/ui/progress'
import { Button } from '@/components/ui/button'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useAuth } from '@/hooks/use-auth'

interface OnboardingModalProps {
  title: string
  description: string
  progress: number
  isFirstStep: boolean
  isLastStep: boolean
  loading?: boolean
  onNext: () => void
  onPrevious: () => void
  onComplete: () => void
  children: React.ReactNode
}

export function OnboardingModal({
  title,
  description,
  progress,
  isFirstStep,
  isLastStep,
  loading,
  onNext,
  onPrevious,
  onComplete,
  children
}: OnboardingModalProps) {
  const t = useTranslations('onboarding')
  const { logout, loading: leaving } = useAuth()

  const leftButton = isFirstStep ? (
    <Button
      type="button"
      variant="outline"
      onClick={logout}
      disabled={leaving}
      className="w-full sm:w-auto"
      data-testid="onboarding-cancel"
    >
      {t('actions.logout')}
    </Button>
  ) : (
    <Button
      type="button"
      variant="outline"
      onClick={onPrevious}
      disabled={loading}
      className="w-full sm:w-auto"
      data-testid="onboarding-previous"
    >
      <ChevronLeft className="h-4 w-4 mr-2" />
      {t('actions.prev')}
    </Button>
  )

  const rightButton = !isLastStep ? (
    <Button
      type="submit"
      disabled={loading}
      className="w-full sm:w-auto"
      data-testid="onboarding-next"
    >
      {loading ? t('actions.creating') : t('actions.next')}
      {loading ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <ChevronRight className="h-4 w-4 ml-2" />}
    </Button>
  ) : (
    <Button
      type="submit"
      disabled={loading}
      className="w-full sm:w-auto bg-green-600 hover:bg-green-700"
      data-testid="onboarding-complete"
    >
      {loading ? t('actions.creating') : t('actions.start')}
      <ChevronRight className="h-4 w-4 ml-2" />
    </Button>
  )

  return (
    <SimpleModal
      open
      // There is nothing behind it: the way out is "Sign out"
      onOpenChange={() => {}}
      canClose={false}
      title={title}
      description={description}
      maxWidth="lg"
    >
      <form
        noValidate
        // With the keyboard open, the field being written stays above the buttons
        className="flex min-h-full flex-col gap-6 pb-4 [&_input]:scroll-mb-40 [&_textarea]:scroll-mb-40"
        data-testid="onboarding-modal"
        onSubmit={(event) => {
          event.preventDefault()
          if (isLastStep) onComplete()
          else onNext()
        }}
      >
        <div className="pt-2">
          <Progress value={progress} className="w-full" />
        </div>

        <div className="flex-1">
          {children}
        </div>

        <div className="sticky bottom-0 left-0 right-0 -mx-6 -mb-4 bg-background/95 px-6 pb-4 pt-3 shadow-[0_-8px_20px_-12px_rgba(15,23,42,0.45)] backdrop-blur-sm sm:static sm:mx-0 sm:mb-0 sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-0 sm:shadow-none sm:backdrop-blur-none">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {leftButton}
            {rightButton}
          </div>
        </div>
      </form>
    </SimpleModal>
  )
}
