import { NextResponse } from 'next/server';
import { getTranslations } from 'next-intl/server';

/** lib/clinic answers in English, and the screens show the text of the answer as it comes */
export async function clinicError({ status, message }: { status: number; message: string }) {
  const text = status === 401 ? (await getTranslations('auth.errors'))('sessionError') : message;
  return NextResponse.json({ error: text, message: text }, { status });
}

/** lib/permissions answers in English with the code of the permission */
export async function permissionError() {
  const text = (await getTranslations('permissions.denied'))('description');
  return NextResponse.json({ error: text, message: text }, { status: 403 });
}

/** Something broke inside. The log keeps the reason, and the person reads what to do */
export async function unexpectedError() {
  const text = (await getTranslations('supplies.errors'))('unexpected');
  return NextResponse.json({ error: text, message: text }, { status: 500 });
}
