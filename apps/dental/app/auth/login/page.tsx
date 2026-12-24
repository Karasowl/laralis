'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CALM_MESSAGES } from '@/app/treatments/components/window-helpers'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { AuthForm } from '@/components/auth/AuthForm'
import { withRedirect } from '@/components/auth/safe-redirect'
import { InputField } from '@/components/ui/form-field'
import { useAuth } from '@/hooks/use-auth'
import { Mail, Lock } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'

type LoginFormData = {
  email: string
  password: string
}

export default function LoginPage() {
  const t = useTranslations('auth.login')
  const tValidation = useTranslations('validation')
  const wantedPage = useSearchParams().get('redirectTo')
  const { login, loading, error, clearError } = useAuth()
  const [remember, setRemember] = useState(false)

  // Schema for login form with translated messages
  const loginSchema = z.object({
    email: z.string().email(tValidation('email')),
    password: z.string().min(6, tValidation('passwordMinLength6'))
  })

  const form = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    // Without starting values: they would erase what was written before the page was awake
    ...CALM_MESSAGES,
  })

  // Clear error when form values change
  useEffect(() => {
    const subscription = form.watch(() => clearError())
    return () => subscription.unsubscribe()
  }, [form, clearError])

  const onSubmit = async (data: LoginFormData) => {
    // When it works, the hook opens the app
    await login({ ...data, remember })
  }

  return (
    <AuthLayout>
      <AuthForm
        title={t('title')}
        description={t('description')}
        form={form}
        onSubmit={onSubmit}
        isSubmitting={loading}
        submitLabel={t('submit')}
        footer={{
          text: t('noAccount'),
          linkText: t('signUp'),
          linkHref: withRedirect('/auth/register', wantedPage)
        }}
        error={error}
      >
        <div className="space-y-3 sm:space-y-4" data-testid="login-form-fields">
          <InputField
            type="email"
            label={t('email')}
            placeholder={t('emailPlaceholder')}
            icon={<Mail />}
            autoComplete="username"
            {...form.register('email')}
            error={form.formState.errors.email?.message}
            required
          />

          <InputField
            type="password"
            label={t('password')}
            placeholder={t('passwordPlaceholder')}
            icon={<Lock />}
            autoComplete="current-password"
            {...form.register('password')}
            error={form.formState.errors.password?.message}
            required
          />

          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="remember"
                className="h-4 w-4"
                checked={remember}
                onCheckedChange={(checked) => setRemember(checked === true)}
              />
              <label htmlFor="remember" className="flex min-h-11 items-center text-xs text-muted-foreground sm:text-sm">
                {t('rememberMe')}
              </label>
            </div>

            <Link
              href="/auth/forgot-password"
              className="inline-flex min-h-11 items-center text-xs text-primary hover:underline sm:text-sm"
            >
              {t('forgotPassword')}
            </Link>
          </div>
        </div>
      </AuthForm>
    </AuthLayout>
  )
}
