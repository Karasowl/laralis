import { NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';

/** lib/clinic answers in English, and the screens show the text of the answer as it comes */
export async function clinicError({ status, message }: { status: number; message: string }) {
  const text = status === 401 ? (await getTranslations('auth.errors'))('sessionError') : message;
  return NextResponse.json({ error: text, message: text }, { status });
}
