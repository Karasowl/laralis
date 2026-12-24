'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { AlertCircle, CheckCircle, Lock } from 'lucide-react'
import { CALM_MESSAGES } from '@/app/treatments/components/window-helpers'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { AuthForm } from '@/components/auth/AuthForm'
import { InputField } from '@/components/ui/form-field'
import { Button } from '@/components/ui/button'

const resetPasswordSchema = z.object({
  password: z.string().min(8),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  path: ['confirmPassword'],
})

type ResetPasswordForm = z.infer<typeof resetPasswordSchema>

function ConvexResetPasswordContent() {
  const t = useTranslations('auth.resetPassword')
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const [checking, setChecking] = useState(true)
  const [email, setEmail] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  const form = useForm<ResetPasswordForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: '',
      confirmPassword: '',
    },
    ...CALM_MESSAGES,
  })

  useEffect(() => {
    async function verifyToken() {
      if (!token) {
        setError(t('noCode'))
        return
      }

      const response = await fetch(`/api/auth/convex-password-reset/verify?token=${encodeURIComponent(token)}`)
      const body = await response.json().catch(() => null)

      if (response.ok && body?.ok) setEmail(body.email)
      else setError(t('invalidCode'))
    }

    verifyToken()
      .catch(() => setError(t('verificationError')))
      .finally(() => setChecking(false))
  }, [token, t])

  const onSubmit = async (data: ResetPasswordForm) => {
    setLoading(true)
    setError(null)

    try {
      const response = await fetch('/api/auth/convex-password-reset/complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token,
          password: data.password,
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok || !body?.ok) throw new Error(body?.error)

      setSuccess(true)
      setTimeout(() => {
        router.push('/')
      }, 1000)
    } catch (reason) {
      console.error('[convex-reset-password] Failed to save the new password', reason)
      setError(t('updateError'))
      setLoading(false)
    }
  }

  if (checking) {
    return (
      <AuthLayout showLogo={false}>
        <div className="text-center space-y-3 sm:space-y-4" role="status">
          <div className="animate-spin rounded-full h-10 w-10 sm:h-12 sm:w-12 border-b-2 border-primary mx-auto" />
          <p className="text-xs sm:text-sm text-muted-foreground">{t('verifying')}</p>
        </div>
      </AuthLayout>
    )
  }

  if (success) {
    return (
      <AuthLayout showLogo={false}>
        <div className="text-center space-y-4 sm:space-y-6" role="status">
          <div className="inline-flex p-3 sm:p-4 bg-green-100 dark:bg-green-900/20 rounded-full">
            <CheckCircle className="h-6 w-6 sm:h-8 sm:w-8 text-green-600 dark:text-green-400" />
          </div>
          <div className="space-y-1 sm:space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold">{t('successTitle')}</h2>
            <p className="text-xs sm:text-sm text-muted-foreground">{t('redirecting')}</p>
          </div>
        </div>
      </AuthLayout>
    )
  }

  if (error && !email) {
    return (
      <AuthLayout showLogo={false}>
        <div className="text-center space-y-4 sm:space-y-6">
          <div className="inline-flex p-3 sm:p-4 bg-destructive/15 dark:bg-destructive/20 rounded-full">
            <AlertCircle className="h-6 w-6 sm:h-8 sm:w-8 text-destructive" />
          </div>
          <div className="space-y-1 sm:space-y-2">
            <h2 className="text-xl sm:text-2xl font-bold">{t('errorTitle')}</h2>
            <p className="text-xs sm:text-sm text-muted-foreground">{error}</p>
          </div>
          <Button variant="outline" className="w-full" onClick={() => router.push('/auth/forgot-password')}>
            {t('tryAgain')}
          </Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout showLogo={false}>
      <AuthForm
        title={t('title')}
        description={email || t('description')}
        form={form}
        onSubmit={onSubmit}
        isSubmitting={loading}
        submitLabel={t('submit')}
        error={error}
      >
        <InputField
          label={t('passwordLabel')}
          type="password"
          placeholder={t('passwordPlaceholder')}
          icon={<Lock />}
          autoComplete="new-password"
          {...form.register('password')}
          error={form.formState.errors.password && t('passwordTooShort')}
          required
        />
        <InputField
          label={t('confirmPasswordLabel')}
          type="password"
          placeholder={t('confirmPasswordPlaceholder')}
          icon={<Lock />}
          autoComplete="new-password"
          {...form.register('confirmPassword')}
          error={form.formState.errors.confirmPassword && t('passwordsDontMatch')}
          required
        />
      </AuthForm>
    </AuthLayout>
  )
}

export default function ConvexResetPasswordPage() {
  return (
    <Suspense fallback={
      <AuthLayout showLogo={false}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto" />
        </div>
      </AuthLayout>
    }>
      <ConvexResetPasswordContent />
    </Suspense>
  )
}
