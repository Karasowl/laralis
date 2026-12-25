'use client';
import { useState, useCallback } from 'react';
import type { ActionId, GuardContext, RequirementId } from './index';
import { evaluateRequirements, getAction, tryAutofix } from './index';
import { track } from '@/lib/analytics';

type CtxProvider = () => GuardContext;

/** What could not be checked stops nobody. The API checks it again when saving. */
async function findMissing(ctx: GuardContext, reqs: RequirementId[]) {
  const { missing, unknown } = await evaluateRequirements(ctx, reqs);
  return missing.filter((id) => !unknown.includes(id));
}

export function useRequirementsGuard(ctxProvider: CtxProvider) {
  const [checking, setChecking] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);

  const ensureReady = useCallback(async (actionId: ActionId, extra?: Partial<GuardContext>) => {
    setChecking(true);
    try {
      const base = ctxProvider();
      const ctx: GuardContext = { ...base, ...extra } as GuardContext;
      const action = getAction(actionId);
      const missing = await findMissing(ctx, action.minRequirements);
      setMissing(missing);
      track({ event: 'guard.open', actionId, clinicId: ctx.clinicId, serviceId: ctx.serviceId, missing });

      if (missing.length === 0) return { allowed: true, missing: [] as string[] };

      // Fire non-invasive autofixers (open drawers/wizards/importers)
      const executed = await tryAutofix(ctx, missing);
      if (executed.length > 0) {
        track({ event: 'autofix.triggered', actionId, clinicId: ctx.clinicId, serviceId: ctx.serviceId, missing: executed });
      }
      const stillMissing = await findMissing(ctx, action.minRequirements);
      setMissing(stillMissing);

      if (stillMissing.length === 0) {
        track({ event: 'unblocked', actionId, clinicId: ctx.clinicId, serviceId: ctx.serviceId });
        return { allowed: true, missing: [] as string[] };
      }
      return { allowed: false, missing: stillMissing };
    } finally {
      setChecking(false);
    }
  }, [ctxProvider]);

  return { ensureReady, checking, missing };
}
