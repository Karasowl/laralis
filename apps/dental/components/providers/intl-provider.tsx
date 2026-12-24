'use client';

import { NextIntlClientProvider, useTranslations } from 'next-intl';
import { ReactNode, useEffect } from 'react';

interface IntlProviderProps {
  messages: any;
  locale: string;
  children: ReactNode;
}

/** The errors of the forms speak the language of the person. Loaded apart: a page without forms does not need it. */
function FormMessages() {
  const t = useTranslations('validation');

  useEffect(() => {
    void import('./zod-messages').then(({ applyZodMessages }) => applyZodMessages(t));
  }, [t]);

  return null;
}

export function IntlProvider({ messages, locale, children }: IntlProviderProps) {
  // Default timezone to avoid next-intl warnings and provide consistent formatting
  const timeZone = 'America/Mexico_City';
  return (
    <NextIntlClientProvider
      messages={messages}
      locale={locale}
      timeZone={timeZone}
      onError={(error) => {
        try {
          // @ts-ignore next-intl error shape
          if (error?.code === 'MISSING_MESSAGE') return;
        } catch {}
        // eslint-disable-next-line no-console
        console.error(error);
      }}
    >
      <FormMessages />
      {children}
    </NextIntlClientProvider>
  );
}
