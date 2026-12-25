import dag from '@/config/requirements-dag.json';
import type { Answer } from './validators';

export type RequirementId =
  | 'depreciation'
  | 'fixed_costs'
  | 'cost_per_min'
  | 'break_even'
  | 'supplies'
  | 'service_recipe';

export type ActionId = 'create_service' | 'create_treatment';

export type GuardContext = {
  workspaceId?: string;
  clinicId: string;
  serviceId?: string;
  cacheKeySuffix?: string;
};

type NodeDef = {
  id: RequirementId;
  level: number;
  dependsOn?: RequirementId[];
  validatorKey: keyof typeof import('./validators');
  autofixKey?: keyof typeof import('./autofix');
};

type ActionDef = {
  id: ActionId;
  minRequirements: RequirementId[];
  snapshotRequired?: boolean;
  defaults?: Record<string, unknown>;
};

const nodes = (dag as any).nodes as NodeDef[];
const actions = (dag as any).actions as ActionDef[];

function topoOrder(reqs: RequirementId[], acc: RequirementId[] = [], seen = new Set<string>()): RequirementId[] {
  for (const r of reqs) {
    if (seen.has(r)) continue;
    seen.add(r);
    const node = nodes.find(n => n.id === r);
    if (!node) continue;
    if (node.dependsOn?.length) topoOrder(node.dependsOn, acc, seen);
    acc.push(node.id);
  }
  // de-dup while preserving order
  return Array.from(new Set(acc));
}

/** Missing has everything that is not known to be complete. Unknown has the part that could not be checked. */
export async function evaluateRequirements(ctx: GuardContext, reqs: RequirementId[]) {
  const ordered = topoOrder(reqs);
  const validators = await import('./validators');

  // All at once: each one waits for the network, and the person is waiting for all of them
  const complete = await Promise.all(ordered.map((id) => {
    const node = nodes.find(n => n.id === id)!;
    return (validators as any)[node.validatorKey](ctx) as Promise<Answer>;
  }));
  return {
    missing: ordered.filter((_, index) => !complete[index]),
    unknown: ordered.filter((_, index) => complete[index] === null),
  };
}

export function getAction(actionId: ActionId): ActionDef {
  const a = actions.find(x => x.id === actionId);
  if (!a) throw new Error(`Unknown action: ${actionId}`);
  return a;
}

export function getNode(id: RequirementId): NodeDef {
  const n = nodes.find(x => x.id === id);
  if (!n) throw new Error(`Unknown node: ${id}`);
  return n;
}

export async function tryAutofix(ctx: GuardContext, missing: RequirementId[]) {
  // Only trigger ONE autofix per ensureReady to avoid loops and UI overload.
  const { openBulkImportSupplies, openQuickRecipeWizard } = await import('./autofix');
  const map: Record<string, (c: GuardContext) => Promise<boolean>> = {
    openBulkImportSupplies,
    openQuickRecipeWizard
  } as any;
  // Pick first missing node that has an autofix
  for (const id of missing) {
    const node = nodes.find(n => n.id === id);
    const key = node?.autofixKey;
    if (key && map[key]) {
      await map[key](ctx);
      return [id];
    }
  }
  return [];
}
