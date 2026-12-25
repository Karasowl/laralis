'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter, useSearchParams } from 'next/navigation'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Mail, CheckCircle, RefreshCw, ArrowLeft, Clock } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { InputField } from '@/components/ui/form-field'
import { usePageTitle } from '@/components/ui/page-title'
import { useAuth } from '@/hooks/use-auth'
import { toast } from 'sonner'

const CONVEX_AUTH_MODE = process.env.NEXT_PUBLIC_AUTH_BACKEND !== 'supabase'

// The code can come pasted from the email with spaces
const withoutSpaces = (value: unknown) => String(value ?? '').replace(/\s/g, '')

export default function VerifyEmailPage() {
  const t = useTranslations('auth.verifyEmail')
  const router = useRouter()
  const searchParams = useSearchParams()
  const email = searchParams.get('email')
  const [resending, setResending] = useState(false)
  const [resendCount, setResendCount] = useState(0)
  const [timeLeft, setTimeLeft] = useState(0)
  const supabase = useMemo(() => createClient(), [])
  const { verifyEmailCode, loading: verifying, error } = useAuth()
  const [code, setCode] = useState('')
  const formRef = useRef<HTMLFormElement>(null)
  usePageTitle(t('title'))

  // What was written before the page was awake
  useEffect(() => {
    if (formRef.current) setCode(withoutSpaces(new FormData(formRef.current).get('code')))
  }, [])

  const handleVerifyCode = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!email || !code || verifying) return
    await verifyEmailCode(email, code)
  }

  useEffect(() => {
    if (CONVEX_AUTH_MODE) return

    let cancelled = false

    supabase.auth.getUser().then(({ data }) => {
      if (cancelled) return
      if (data.user?.email_confirmed_at || data.user?.confirmed_at) {
        router.replace('/')
      }
    }).catch((error) => {
      console.error('[verify-email] Failed to check current user:', error)
    })

    return () => {
      cancelled = true
    }
  }, [router, supabase])

  // Timer for resend cooldown
  useEffect(() => {
    if (timeLeft > 0) {
      const timer = setTimeout(() => setTimeLeft(timeLeft - 1), 1000)
      return () => clearTimeout(timer)
    }
  }, [timeLeft])

  const handleResend = async () => {
    if (!email || resending || timeLeft > 0) return

    setResending(true)
    try {
      // IMPORTANT: Include emailRedirectTo so Supabase knows where to send users after clicking the link
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`
        }
      })

      if (error) {
        console.error('[verify-email] Resend error:', error)
        toast.error(error.message || t('resendError'))
      } else {
        toast.success(t('resendSuccess'))
        setResendCount(resendCount + 1)
        setTimeLeft(60) // 60 second cooldown
      }
    } catch (error) {
      console.error('[verify-email] Resend exception:', error)
      toast.error(t('resendError'))
    } finally {
      setResending(false)
    }
  }

  const handleBackToLogin = () => {
    router.push('/auth/login')
  }

  return (
    <AuthLayout>
      <div className="w-full">
          <div className="space-y-3 pb-4 text-center sm:space-y-4 sm:pb-6">
            <div className="mx-auto h-12 w-12 sm:h-16 sm:w-16 rounded-full bg-primary/10 dark:bg-primary/20 flex items-center justify-center">
              <Mail className="h-6 w-6 sm:h-8 sm:w-8 text-primary dark:text-primary" />
            </div>
            <div className="space-y-1 sm:space-y-2">
              <h2 className="text-xl font-bold text-foreground sm:text-2xl">{t('title')}</h2>
              <p className="break-words text-xs text-muted-foreground sm:text-sm">
                {email ? t('sentTo', { email }) : t('checkInbox')}
              </p>
            </div>
          </div>

          <div className="space-y-3 sm:space-y-4">
            {/* Convex Auth: enter the emailed OTP code to finish sign-up */}
            {CONVEX_AUTH_MODE && email && (
              <form ref={formRef} method="post" onSubmit={handleVerifyCode} className="space-y-3">
                <InputField
                  label={t('codeLabel')}
                  helperText={t('enterCode')}
                  name="code"
                  value={code}
                  onChange={(value: unknown) => setCode(withoutSpaces(value))}
                  error={error ?? undefined}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder={t('codePlaceholder')}
                  className="text-center tracking-widest"
                  required
                />
                <Button
                  type="submit"
                  disabled={verifying || !code}
                  className="w-full justify-center"
                >
                  {verifying ? (
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle className="mr-2 h-4 w-4" />
                  )}
                  <span>{t('verify')}</span>
                </Button>
                <p className="text-xs text-muted-foreground sm:text-sm">{t('notReceived')}</p>
              </form>
            )}

            {/* Action buttons - Vertical stack always */}
            <div className="flex flex-col gap-3 w-full">
              {!CONVEX_AUTH_MODE && (
              <Button
                onClick={handleResend}
                disabled={resending || timeLeft > 0}
                variant="default"
                className="w-full justify-center"
                size="default"
              >
                {resending ? (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                    <span>{t('resending')}</span>
                  </>
                ) : timeLeft > 0 ? (
                  <>
                    <Clock className="mr-2 h-4 w-4" />
                    <span>{t('waitTime', { seconds: timeLeft })}</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    <span>{t('resendEmail')}</span>
                  </>
                )}
              </Button>
              )}

              <Button
                onClick={handleBackToLogin}
                variant="outline"
                className="w-full justify-center"
                size="default"
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                {t('backToLogin')}
              </Button>
            </div>

            {resendCount > 0 && (
              <p className="text-xs text-center text-muted-foreground pt-2">
                {t('resendAttempts', { count: resendCount })}
              </p>
            )}
          </div>
      </div>
    </AuthLayout>
  )
}
