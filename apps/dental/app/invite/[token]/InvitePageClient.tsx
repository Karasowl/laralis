'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  CheckCircle,
  XCircle,
  AlertTriangle,
  Clock,
  Building2,
  User,
  Loader2,
  LogIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';
import { es, enUS } from 'date-fns/locale';
import { useLocale } from 'next-intl';
import { withRedirect } from '@/components/auth/safe-redirect';
import { useInvite, type InviteProblem } from './use-invite';

const PROBLEMS: Record<InviteProblem, { icon: typeof Clock; tone: string; text: string }> = {
  expired: { icon: Clock, tone: 'text-destructive', text: 'expired' },
  accepted: { icon: CheckCircle, tone: 'text-green-600', text: 'alreadyAccepted' },
  rejected: { icon: XCircle, tone: 'text-muted-foreground', text: 'alreadyRejected' },
  invalid: { icon: AlertTriangle, tone: 'text-destructive', text: 'invalid' },
  notLoaded: { icon: AlertTriangle, tone: 'text-destructive', text: 'notLoaded' },
};

interface InvitePageClientProps {
  token: string;
}

export function InvitePageClient({ token }: InvitePageClientProps) {
  const t = useTranslations('invite');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const { invitation, problem, loading, reload, answer } = useInvite(token);

  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [sending, setSending] = useState<'accept' | 'reject' | null>(null);
  const [status, setStatus] = useState<'pending' | 'accepted' | 'rejected'>('pending');

  const dateLocale = locale === 'es' ? es : enUS;

  // The server is the one that knows: the session is not readable from the browser
  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((response) => setIsAuthenticated(response.ok))
      .catch(() => setIsAuthenticated(false));
  }, []);

  // A new page, so the list of clinics of the person includes the one they just joined
  useEffect(() => {
    if (status !== 'accepted') return;
    const timer = setTimeout(() => window.location.assign('/'), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  const handleAnswer = async (kind: 'accept' | 'reject') => {
    setSending(kind);
    const result = await answer(kind);
    setSending(null);

    if (result.ok) {
      setStatus(kind === 'accept' ? 'accepted' : 'rejected');
    } else if (result.reason === 'session') {
      setIsAuthenticated(false);
    } else if (result.reason === 'changed') {
      // It expired or was answered somewhere else: the page says it
      void reload();
    } else if (result.reason === 'otherEmail') {
      toast.error(t('otherEmail', { email: result.email ?? '' }));
    } else {
      toast.error(t(kind === 'accept' ? 'acceptError' : 'rejectError'));
    }
  };

  const handleLogin = () => {
    router.push(withRedirect('/auth/login', `/invite/${token}`));
  };

  const handleSignup = () => {
    router.push(withRedirect('/auth/register', `/invite/${token}`));
  };

  // Loading state
  if (loading || isAuthenticated === null) {
    return (
      <Card>
        <CardHeader className="text-center">
          <Skeleton className="h-12 w-12 rounded-full mx-auto mb-4" />
          <Skeleton className="h-6 w-48 mx-auto mb-2" />
          <Skeleton className="h-4 w-64 mx-auto" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </CardContent>
        <CardFooter className="flex gap-2">
          <Skeleton className="h-10 flex-1" />
          <Skeleton className="h-10 flex-1" />
        </CardFooter>
      </Card>
    );
  }

  if (problem || !invitation) {
    const { icon: Icon, tone, text } = PROBLEMS[problem ?? 'notLoaded'];

    return (
      <Card className="text-center">
        <CardHeader>
          <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-4">
            <Icon className={cn('h-6 w-6', tone)} aria-hidden="true" />
          </div>
          <CardTitle>{t(`${text}.title`)}</CardTitle>
          <CardDescription>{t(`${text}.description`)}</CardDescription>
        </CardHeader>
        <CardFooter className="justify-center">
          {problem === 'notLoaded' ? (
            <Button onClick={() => void reload()}>{tCommon('retry')}</Button>
          ) : (
            <Button variant="outline" onClick={() => router.push(isAuthenticated ? '/' : '/auth/login')}>
              {t(isAuthenticated ? 'goHome' : 'goToLogin')}
            </Button>
          )}
        </CardFooter>
      </Card>
    );
  }

  // Success states
  if (status === 'accepted') {
    return (
      <Card className="text-center">
        <CardHeader>
          <div className="mx-auto w-12 h-12 rounded-full bg-green-100 dark:bg-green-900/20 flex items-center justify-center mb-4">
            <CheckCircle className="h-6 w-6 text-green-600" />
          </div>
          <CardTitle>{t('accepted.title')}</CardTitle>
          <CardDescription>{t('accepted.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            {t('accepted.redirecting')}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (status === 'rejected') {
    return (
      <Card className="text-center">
        <CardHeader>
          <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-4">
            <XCircle className="h-6 w-6 text-muted-foreground" />
          </div>
          <CardTitle>{t('rejected.title')}</CardTitle>
          <CardDescription>{t('rejected.description')}</CardDescription>
        </CardHeader>
        <CardFooter className="justify-center">
          <Button variant="outline" onClick={() => router.push('/')}>
            {t('goHome')}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  // Main invitation view
  return (
    <Card>
      <CardHeader className="text-center">
        <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
          <Building2 className="h-8 w-8 text-primary" />
        </div>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>
          {t('description', { workspace: invitation.workspace?.name })}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Inviter info */}
        <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
          <Avatar className="h-10 w-10">
            <AvatarFallback>
              {(invitation.inviter?.full_name || invitation.inviter?.email || '')
                .substring(0, 2)
                .toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1">
            <p className="text-sm font-medium">
              {invitation.inviter?.full_name || invitation.inviter?.email}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('invitedYou')}
            </p>
          </div>
        </div>

        {/* Role and workspace info */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{t('workspace')}</span>
            <span className="font-medium">{invitation.workspace?.name}</span>
          </div>
          {invitation.clinic && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{t('clinic')}</span>
              <span className="font-medium">{invitation.clinic.name}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{t('role')}</span>
            <Badge variant="secondary">{t(`roles.${invitation.role}`)}</Badge>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{t('expires')}</span>
            <span className="text-muted-foreground">
              {formatDistanceToNow(new Date(invitation.expires_at), {
                addSuffix: true,
                locale: dateLocale,
              })}
            </span>
          </div>
        </div>

        {/* Personal message */}
        {invitation.message && (
          <div className="p-3 rounded-lg bg-muted/50 border-l-4 border-primary">
            <p className="text-sm italic">&ldquo;{invitation.message}&rdquo;</p>
          </div>
        )}

        {/* Auth required notice */}
        {!isAuthenticated && (
          <div className="p-3 rounded-lg bg-yellow-50 dark:bg-yellow-950/20 border border-yellow-200 dark:border-yellow-800">
            <p className="text-sm text-yellow-800 dark:text-yellow-200">
              {t('authRequired')}
            </p>
          </div>
        )}
      </CardContent>

      <CardFooter className="flex flex-col gap-3">
        {isAuthenticated ? (
          // Authenticated: Show accept/reject buttons
          <div className="flex gap-2 w-full">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => handleAnswer('reject')}
              disabled={sending !== null}
            >
              {sending === 'reject' && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              <span>{t('reject')}</span>
            </Button>
            <Button
              className="flex-1"
              onClick={() => handleAnswer('accept')}
              disabled={sending !== null}
            >
              {sending === 'accept' && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              <span>{t('accept')}</span>
            </Button>
          </div>
        ) : (
          // Not authenticated: Show login/signup buttons
          <>
            <Button className="w-full" onClick={handleLogin}>
              <LogIn className="h-4 w-4 mr-2" />
              {t('loginToAccept')}
            </Button>
            <Button variant="outline" className="w-full" onClick={handleSignup}>
              <User className="h-4 w-4 mr-2" />
              {t('createAccount')}
            </Button>
          </>
        )}
      </CardFooter>
    </Card>
  );
}
