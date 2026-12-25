'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { AppLayout } from '@/components/layouts/AppLayout'
import { PageHeader } from '@/components/ui/PageHeader'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { useWorkspace } from '@/contexts/workspace-context'
import { ApiError, requestErrorMessage, sendJson } from '@/lib/api/browser'
import { evaluateRequirements } from '@/lib/requirements'
import { toast } from 'sonner'
import { SetupComplete } from './components/SetupComplete'
import { SetupProgress } from './components/SetupProgress'
import { StepPanel } from './components/StepPanel'
import { STEP_IDS, STEP_ROUTES, SUGGESTED_STEP, type RequirementId } from './steps'

/** Whether each step of the clinic is complete. The ones that could never be checked are not here. */
type CheckedSteps = { clinicId?: string; done: Partial<Record<RequirementId, boolean>> }

type StepDefinition = {
  id: RequirementId
  title: string
  caption: string
  description: string
  action: { href: string; label: string }
}

export default function SetupPage() {
  const router = useRouter()
  const { workspace, currentClinic, loading, refreshWorkspaces, setWorkspace } = useWorkspace()
  const tRoot = useTranslations()
  const t = useTranslations('setupWizard')
  const stepT = useTranslations('setupWizard.steps')

  const steps = useMemo<StepDefinition[]>(
    () =>
      STEP_IDS.map((id) => ({
        id,
        title: stepT(`${id}.title`),
        caption: stepT(`${id}.caption`),
        description: stepT(`${id}.description`),
        action: { href: STEP_ROUTES[id], label: stepT(`${id}.action`) }
      })),
    [stepT]
  )

  const [activeStepId, setActiveStepId] = useState<RequirementId>(steps[0]?.id ?? 'depreciation')
  const [reopened, setReopened] = useState(false)
  const [ready, setReady] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState<CheckedSteps>({ done: {} })

  const requirementIds = useMemo<RequirementId[]>(() => steps.map((step) => step.id), [steps])
  const isStepDone = useCallback((id: RequirementId) => checked.done[id] === true, [checked])

  const activeStep = steps.find((step) => step.id === activeStepId) ?? steps[0]
  const activeIndex = steps.findIndex((step) => step.id === activeStepId)
  const nextStep = activeIndex >= 0 ? steps[activeIndex + 1] : undefined
  const firstPendingIndex = useMemo(
    () => steps.findIndex((step) => step.id !== SUGGESTED_STEP && !isStepDone(step.id)),
    [steps, isStepDone]
  )
  const maxAccessibleIndex = firstPendingIndex === -1 ? steps.length - 1 : firstPendingIndex
  const canAdvance = activeStepId === SUGGESTED_STEP || isStepDone(activeStepId)

  const allChecked = steps.every((step) => checked.done[step.id] !== undefined)
  const allDone = steps.every((step) => isStepDone(step.id))
  // Nothing else is asked once everything is ready, unless the person opens a step to change it
  const showComplete = allDone && !reopened
  const openStep = useCallback((id: RequirementId) => {
    setReopened(true)
    setActiveStepId(id)
  }, [])

  const clinicId = useMemo(() => {
    if (currentClinic?.id) return currentClinic.id
    try {
      if (typeof document !== 'undefined') {
        const cookieMatch = document.cookie.match(/(?:^|; )clinicId=([^;]+)/)
        if (cookieMatch) return decodeURIComponent(cookieMatch[1])
      }
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem('selectedClinicId')
        if (stored) return stored
      }
    } catch {}
    return undefined
  }, [currentClinic?.id])

  const mountedRef = useRef(false)
  const setupTouchRef = useRef<string | null>(null)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!workspace?.id || workspace.onboarding_completed || setupTouchRef.current === workspace.id) return
    setupTouchRef.current = workspace.id
    void fetch(`/api/workspaces/${workspace.id}/lifecycle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resume_setup' })
    }).catch((error) => {
      console.warn('[setup] failed to touch setup lifecycle', error)
    })
  }, [workspace?.id, workspace?.onboarding_completed])

  const refreshStatus = useCallback(async () => {
    if (!clinicId || !mountedRef.current) return null
    setChecking(true)
    try {
      const result = await evaluateRequirements(
        { clinicId, workspaceId: workspace?.id ?? undefined, cacheKeySuffix: Date.now().toString() },
        requirementIds
      )
      if (!mountedRef.current) return result

      const answered = requirementIds.filter((id) => !result.unknown.includes(id))
      if (answered.length < requirementIds.length) toast.error(t('toasts.checkError'))
      // A step that could not be checked stays as it was
      setChecked((last) => {
        if (last.clinicId === clinicId && answered.length === 0) return last
        const done: CheckedSteps['done'] = last.clinicId === clinicId ? { ...last.done } : {}
        answered.forEach((id) => { done[id] = !result.missing.includes(id) })
        return { clinicId, done }
      })
      return result
    } catch (error) {
      if (mountedRef.current) {
        console.error('Failed to evaluate setup requirements', error)
        toast.error(t('toasts.checkError'))
      }
      return null
    } finally {
      if (mountedRef.current) {
        setChecking(false)
      }
    }
  }, [clinicId, requirementIds, t, workspace?.id])

  useEffect(() => {
    if (!clinicId) {
      setReady(true)
      return
    }

    let isMounted = true
    ;(async () => {
      try {
        await refreshStatus()
      } finally {
        if (isMounted) {
          setReady(true)
        }
      }
    })()

    return () => {
      isMounted = false
    }
  }, [clinicId, refreshStatus])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).__LARALIS_REFRESH_SETUP = refreshStatus
    }
    return () => {
      if (typeof window !== 'undefined' && (window as any).__LARALIS_REFRESH_SETUP === refreshStatus) {
        delete (window as any).__LARALIS_REFRESH_SETUP
      }
    }
  }, [refreshStatus])

  const finishSetup = useCallback(async () => {
    if (finishing || !allDone) return

    setFinishing(true)
    try {
      // Obtener workspace ID del contexto o de localStorage/cookies como fallback
      let workspaceId = workspace?.id

      if (!workspaceId) {
        // Intentar obtener de localStorage/cookies
        try {
          const stored = localStorage.getItem('selectedWorkspaceId')
          if (stored) {
            workspaceId = stored
          } else {
            const cookieMatch = document.cookie.match(/(?:^|; )workspaceId=([^;]+)/)
            if (cookieMatch) {
              workspaceId = decodeURIComponent(cookieMatch[1])
            }
          }
        } catch (e) {
          console.error('Error reading workspace ID from storage:', e)
        }

        // Si aún no hay workspace ID, intentar refrescar
        if (!workspaceId) {
          await refreshWorkspaces()
          await new Promise(resolve => setTimeout(resolve, 500))
          workspaceId = workspace?.id
        }
      }

      // Verificar si finalmente tenemos un workspace ID
      if (!workspaceId) {
        toast.error(t('toasts.workspaceMissing'))
        setFinishing(false)
        return
      }

      await sendJson(`/api/workspaces/${workspaceId}`, { method: 'PUT', body: { onboarding_completed: true } })

      // Actualizar el workspace en el contexto si existe
      if (workspace) {
        try {
          setWorkspace({
            ...workspace,
            onboarding_completed: true,
            status: 'active' as any,
            setup_completed_at: new Date().toISOString()
          })
        } catch {}
      }

      await refreshWorkspaces()
      router.replace('/')
    } catch (error) {
      // The route explains only in English why it refuses something
      const isKnown = error instanceof ApiError && (error.passing || [401, 403].includes(error.status))
      toast.error(isKnown ? requestErrorMessage(error, tRoot) : t('toasts.finishError'))
      setFinishing(false)
    }
  }, [allDone, finishing, refreshWorkspaces, router, setWorkspace, t, tRoot, workspace])

  const handleNextStep = useCallback(async () => {
    if (!nextStep) return
    if (!canAdvance) {
      const status = await refreshStatus()
      if (status?.unknown.includes(activeStepId)) return
      if (!status || status.missing.includes(activeStepId)) {
        toast.info(t('navigation.locked'))
        return
      }
    }
    setActiveStepId(nextStep.id)
  }, [nextStep, canAdvance, refreshStatus, activeStepId, t])

  // Each check leads to the first pending step. After that the person can open a finished one to adjust it.
  useEffect(() => {
    if (!ready || !checked.clinicId) return
    setReopened(false)
    const [firstPending, secondPending] = steps.filter((step) => !checked.done[step.id])
    setActiveStepId((active) =>
      // Whoever already went past the suggested one stays where they are
      firstPending?.id === SUGGESTED_STEP && secondPending?.id === active
        ? active
        : (firstPending ?? steps[steps.length - 1]).id
    )
  }, [ready, checked, steps])

  if (!ready) {
    return (
      <AppLayout>
        <PageSkeleton />
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-6xl space-y-6 p-4 pb-32 lg:p-8 lg:pb-8" data-testid="setup-page">
        <PageHeader title={t('header.title')} subtitle={t('header.subtitle')} />

        <SetupProgress
          steps={steps}
          activeStepId={showComplete ? null : activeStepId}
          isStepDone={isStepDone}
          maxAccessibleIndex={maxAccessibleIndex}
          known={allChecked}
          checking={checking}
          loading={loading}
          onRefresh={refreshStatus}
          onOpen={openStep}
        />

        {showComplete ? (
          <SetupComplete finishing={finishing} onFinish={finishSetup} />
        ) : (
          <Card className="space-y-6 p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <span className="text-xs font-semibold uppercase text-muted-foreground">
                  {t('currentStep.label', { index: activeIndex + 1, total: steps.length })}
                </span>
                <h2 className="text-xl font-semibold md:text-2xl">{activeStep?.title}</h2>
                <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                  {activeStep?.description}
                </p>
              </div>
              <Badge variant={isStepDone(activeStepId) ? 'default' : 'secondary'}>
                {isStepDone(activeStepId) ? t('currentStep.validated') : t('currentStep.inProgress')}
              </Badge>
            </div>

            <StepPanel
              step={activeStep}
              missing={checked.done[activeStepId] === false}
              clinicId={clinicId}
              checking={checking}
              onRefresh={refreshStatus}
            />

            <div className="flex justify-end gap-2 pt-2">
              {/* With every step ready the way out is always in view, whatever step is open */}
              <Button
                onClick={allDone ? finishSetup : handleNextStep}
                disabled={finishing || (!nextStep && !allDone)}
              >
                {allDone
                  ? t(finishing ? 'navigation.completing' : 'navigation.completeReady')
                  : t(nextStep ? 'navigation.nextShort' : 'navigation.completeDisabled')}
              </Button>
            </div>
          </Card>
        )}
      </div>
    </AppLayout>
  )
}
