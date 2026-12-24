import { createHash } from 'node:crypto';
import { z } from 'zod';
import { getConvexDocumentByLegacyId } from '@/lib/convex/server';
import type { ImportedRecord } from './asset-record';

/**
 * The screen chooses the id of what it creates. When the answer gets lost on the way the person saves
 * again, and what was stored the first time is found by its id. The id of another clinic is not used.
 */
export async function resolveSentId(table: 'assets' | 'fixed_costs' | 'services', sentId: unknown, clinicId: string) {
  const id = z.string().uuid().safeParse(sentId).data;
  const known = id ? await getConvexDocumentByLegacyId(table, id) as ImportedRecord | null : null;
  return {
    id: id && !known ? id : crypto.randomUUID(),
    stored: known?.clinic_id === clinicId ? known : null,
  };
}

/** An id that is always the same for the same text, so what is saved twice is written over and not repeated */
export const idFrom = (text: string) =>
  createHash('sha256').update(text).digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');
