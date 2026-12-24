'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useWorkspace } from '@/contexts/workspace-context';

/** The guide of the initial setup leaves it when it opens one of its screens */
const CAME_FROM_SETUP = 'return_to_setup';

/**
 * Whoever is still setting up the clinic goes back to the guide when a screen has saved its part.
 * The function says whether the person goes back.
 */
export function useSetupStep() {
  const router = useRouter();
  const { workspace } = useWorkspace();
  const onScreen = useRef(true);

  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);

  return () => {
    let cameFromSetup = false;
    try {
      cameFromSetup = sessionStorage.getItem(CAME_FROM_SETUP) === '1';
      sessionStorage.removeItem(CAME_FROM_SETUP);
    } catch {}
    const settingUp = !(workspace?.onboarding_completed ?? !cameFromSetup);
    // The answer may arrive when the person is already writing on another screen
    if (!settingUp || !onScreen.current) return false;
    router.push('/setup');
    return true;
  };
}
