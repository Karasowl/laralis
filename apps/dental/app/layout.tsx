import type { Viewport } from 'next';
import { getMessages, getLocale, getTranslations } from 'next-intl/server';
import "./globals.css";
import { CloseOnBackListener } from '@/components/ui/close-on-back';
import { Toaster } from '@/components/ui/toaster';
import { WorkspaceProvider } from '@/contexts/workspace-context';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { BrowserExtensionsCleanup } from '@/components/providers/browser-extensions-cleanup';
import { FirstLanguage } from '@/components/providers/first-language';
import { IntlProvider } from '@/components/providers/intl-provider';
import { NumberWheelGuard } from '@/components/providers/number-wheel-guard';
import { StorageFallback } from '@/components/providers/storage-fallback';
import { SwrProvider } from '@/components/providers/swr-provider';
import { FloatingAssistant } from '@/components/ai-assistant/FloatingAssistant';
import { TawkChat } from '@/components/tawk-chat';
import { getAuthBackend } from '@/lib/auth/convex-session';
import { ConvexAuthNextjsServerProvider } from '@convex-dev/auth/nextjs/server';
import { ConvexAuthClientProvider } from '@/components/providers/convex-auth-provider';

// Each page puts its own name in front (see usePageTitle)
export async function generateMetadata() {
  const t = await getTranslations('auth.layout');
  return { title: 'Laralis', description: t('mobileTagline'), other: { google: 'notranslate' } };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // The keyboard of the phone makes the page shorter instead of covering the buttons of a window
  interactiveWidget: 'resizes-content',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [messages, locale] = await Promise.all([
    getMessages(),
    getLocale()
  ]);

  // Convex Auth is mounted only when AUTH_BACKEND is convex/dual (default supabase
  // => the Convex client/provider are never constructed; behavior is unchanged).
  const convexAuthOn = getAuthBackend() !== 'supabase';

  const appStack = (
    <IntlProvider messages={messages} locale={locale}>
      <SwrProvider>
        <WorkspaceProvider>
          {children}
          <FloatingAssistant />
          <TawkChat />
          <CloseOnBackListener />
          <NumberWheelGuard />
          <FirstLanguage />
          <Toaster />
        </WorkspaceProvider>
      </SwrProvider>
    </IntlProvider>
  );

  const tree = (
    // The app has its own languages. The translator of the browser replaces the texts of the page: signing in or
    // saving broke the screen, and an amount that changed could keep showing the old one
    <html lang={locale} translate="no" suppressHydrationWarning>
      <body className="font-sans antialiased" suppressHydrationWarning data-gramm="false" data-gramm_editor="false" data-enable-grammarly="false">
        <StorageFallback />
        <BrowserExtensionsCleanup />
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          storageKey="laralis-theme"
        >
          {convexAuthOn ? <ConvexAuthClientProvider>{appStack}</ConvexAuthClientProvider> : appStack}
        </ThemeProvider>
      </body>
    </html>
  );

  return convexAuthOn ? <ConvexAuthNextjsServerProvider>{tree}</ConvexAuthNextjsServerProvider> : tree;
}
