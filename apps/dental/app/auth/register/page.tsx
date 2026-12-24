'use client'

import React, { useEffect, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { AuthForm } from '@/components/auth/AuthForm'
import { withRedirect } from '@/components/auth/safe-redirect'
import { InputField } from '@/components/ui/form-field'
import { useAuth } from '@/hooks/use-auth'
import { Mail, Lock, User, Check } from 'lucide-react'

type RegisterFormData = {
  firstName: string
  lastName: string
  email: string
  password: string
  confirmPassword: string
  acceptTerms: boolean
}

// PERFORMANCE FIX: Memoized password strength indicator
const PasswordStrength = React.memo(function PasswordStrength({ password }: { password: string }) {
  const t = useTranslations('auth.register')

  // PERFORMANCE: Memoize expensive checks calculation
  const checks = useMemo(() => [
    { label: t('passwordMinLength'), valid: password.length >= 8 },
    { label: t('passwordUppercase'), valid: /[A-Z]/.test(password) },
    { label: t('passwordLowercase'), valid: /[a-z]/.test(password) },
    { label: t('passwordNumber'), valid: /[0-9]/.test(password) }
  ], [password, t])

  const strength = useMemo(() => checks.filter(c => c.valid).length, [checks])

  const strengthLabel = useMemo(() =>
    strength === 0 ? '' :
    strength === 1 ? t('weak') :
    strength === 2 ? t('fair') :
    strength === 3 ? t('good') :
    t('strong')
  , [strength, t])

  const strengthColor = useMemo(() =>
    strength === 0 ? 'bg-muted' :
    strength === 1 ? 'bg-destructive' :
    strength === 2 ? 'bg-amber-500' :
    strength === 3 ? 'bg-primary' :
    'bg-emerald-500'
  , [strength])

  if (!password) return null

  return (
    <div className="space-y-2 mt-2">
      <div className="flex items-center gap-2">
        <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
          <div
            className={`h-full transition-all ${strengthColor}`}
            style={{ width: `${(strength / 4) * 100}%` }}
          />
        </div>
        {strengthLabel && (
          <span className="text-xs text-muted-foreground">{strengthLabel}</span>
        )}
      </div>
      
      <div className="space-y-1">
        {checks.map((check, index) => (
          <div key={index} className="flex items-center gap-2">
            <div className={`rounded-full p-0.5 ${
              check.valid ? 'bg-emerald-500' : 'bg-muted'
            }`}>
              <Check className="h-2.5 w-2.5 text-white" />
            </div>
            <span className={`text-xs ${
              check.valid ? 'text-emerald-600 dark:text-emerald-500' : 'text-muted-foreground'
            }`}>
              {check.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
})

export default function RegisterPage() {
  const t = useTranslations('auth.register')
  const tValidation = useTranslations('validation')
  const wantedPage = useSearchParams().get('redirectTo')
  const { register, loading, error, clearError } = useAuth()

  // Create schema with translated messages
  const registerSchema = z.object({
    firstName: z.string().trim().min(2, tValidation('required')),
    lastName: z.string().trim().min(2, tValidation('required')),
    email: z.string().email(tValidation('email')),
    password: z.string()
      .min(8, tValidation('passwordMinLength8'))
      .regex(/[A-Z]/, tValidation('passwordUppercase'))
      .regex(/[a-z]/, tValidation('passwordLowercase'))
      .regex(/[0-9]/, tValidation('passwordNumber')),
    confirmPassword: z.string(),
    acceptTerms: z.boolean().refine(val => val === true, {
      message: tValidation('acceptTerms')
    })
  }).refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: tValidation('passwordsNoMatch')
  })

  const form = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      confirmPassword: '',
      acceptTerms: false
    },
    mode: 'onBlur', // PERFORMANCE: Validate only on blur
  })

  // PERFORMANCE FIX: Use useWatch instead of form.watch for better performance
  const password = useWatch({ control: form.control, name: 'password', defaultValue: '' })

  // Clear error when form values change
  useEffect(() => {
    const subscription = form.watch(() => clearError())
    return () => subscription.unsubscribe()
  }, [form, clearError])

  const onSubmit = async (data: RegisterFormData) => {
    // When it works, the hook opens the page to confirm the email
    await register({
      email: data.email,
      password: data.password,
      confirmPassword: data.confirmPassword,
      firstName: data.firstName,
      lastName: data.lastName
    })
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
          text: t('haveAccount'),
          linkText: t('signIn'),
          linkHref: withRedirect('/auth/login', wantedPage)
        }}
        error={error}
      >
        <div className="space-y-3 sm:space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
            <InputField
              label={t('firstName')}
              placeholder={t('firstNamePlaceholder')}
              icon={<User />}
              autoComplete="given-name"
              {...form.register('firstName')}
              error={form.formState.errors.firstName?.message}
              required
            />

            <InputField
              label={t('lastName')}
              placeholder={t('lastNamePlaceholder')}
              icon={<User />}
              autoComplete="family-name"
              {...form.register('lastName')}
              error={form.formState.errors.lastName?.message}
              required
            />
          </div>

          <InputField
            type="email"
            label={t('email')}
            placeholder={t('emailPlaceholder')}
            icon={<Mail />}
            autoComplete="email"
            {...form.register('email')}
            error={form.formState.errors.email?.message}
            required
          />

          <div className="space-y-2">
            <InputField
              type="password"
              label={t('password')}
              placeholder={t('passwordPlaceholder')}
              icon={<Lock />}
              autoComplete="new-password"
              {...form.register('password')}
              error={form.formState.errors.password?.message}
              required
            />
            <PasswordStrength password={password} />
          </div>

          <InputField
            type="password"
            label={t('confirmPassword')}
            placeholder={t('confirmPasswordPlaceholder')}
            icon={<Lock />}
            autoComplete="new-password"
            {...form.register('confirmPassword')}
            error={form.formState.errors.confirmPassword?.message}
            required
          />

          <div className="space-y-2">
            <label className="flex items-start space-x-2">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 flex-shrink-0 rounded"
                {...form.register('acceptTerms')}
              />
              <span className="text-xs sm:text-sm text-muted-foreground">
                {t('agreeToTerms')}{' '}
                <a href="/terms" target="_blank" rel="noopener" className="text-primary hover:underline">
                  {t('termsOfService')}
                </a>{' '}
                {t('and')}{' '}
                <a href="/privacy" target="_blank" rel="noopener" className="text-primary hover:underline">
                  {t('privacyPolicy')}
                </a>
              </span>
            </label>
            {form.formState.errors.acceptTerms && (
              <p role="alert" className="text-sm text-destructive">{form.formState.errors.acceptTerms.message}</p>
            )}
          </div>
        </div>
      </AuthForm>
    </AuthLayout>
  )
}
