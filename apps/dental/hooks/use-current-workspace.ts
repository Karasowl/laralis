'use client';

import { useWorkspace } from '@/contexts/workspace-context';

/** The workspace of the active clinic. */
export function useCurrentWorkspace() {
  const { workspace, loading, error } = useWorkspace();
  return { workspace, loading, error };
}
