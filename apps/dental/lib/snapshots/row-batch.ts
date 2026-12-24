/**
 * Writes many Convex rows as a unit.
 *
 * Every batch is one Convex transaction (convex/rowBatch.ts): all of it is stored or none
 * is. What fits in one batch is therefore safe by itself. A larger set needs several, and
 * applyRowOperations tells the caller how many finished so it can undo them.
 */
import { makeFunctionReference } from 'convex/server'
import {
  deleteConvexDocumentByLegacyId,
  getConvexHttpClient,
  prepareConvexRow,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'

export type Row = Record<string, unknown>

export type RowOperation =
  | { op: 'put'; table: string; row: Row & { id: string } }
  | { op: 'delete'; table: string; id: string }

// A Convex transaction allows 4,096 index reads, 16,000 written documents and 16 MiB, and all of
// them together 4 MiB per second. Each operation costs one index read. A batch stays below all four.
export const MAX_BATCH_OPERATIONS = 1000
export const MAX_BATCH_BYTES = 2 * 1024 * 1024

const TOO_MUCH_PER_SECOND = /TooManyWrites/
const PAUSE_MS = 1000
const MAX_PAUSES = 30

// One by one each change takes a while, and a request that runs out of time leaves half of them.
const MAX_ONE_BY_ONE = 200

const applyRef = makeFunctionReference<'mutation'>('rowBatch:apply')
const UNAVAILABLE_RECHECK_MS = 60_000

let availableFor: string | null = null
let unavailableUntil = 0

/** Raised when a batch fails. The others are already stored. */
export class PartialWriteError extends Error {
  constructor(
    /** Also the one that failed: Convex may have stored it and its answer be lost on the way. */
    public readonly applied: RowOperation[],
    public readonly cause: unknown
  ) {
    super(cause instanceof Error ? cause.message : String(cause))
    this.name = 'PartialWriteError'
  }
}

function operationSize(operation: RowOperation) {
  return operation.op === 'put' ? JSON.stringify(operation.row).length : operation.id.length
}

export function splitIntoBatches(
  operations: RowOperation[],
  maxOperations = MAX_BATCH_OPERATIONS,
  maxBytes = MAX_BATCH_BYTES
): RowOperation[][] {
  const batches: RowOperation[][] = []
  let current: RowOperation[] = []
  let bytes = 0

  for (const operation of operations) {
    const size = operationSize(operation)
    if (current.length > 0 && (current.length >= maxOperations || bytes + size > maxBytes)) {
      batches.push(current)
      current = []
      bytes = 0
    }
    current.push(operation)
    bytes += size
  }
  if (current.length > 0) batches.push(current)
  return batches
}

function bridgeSecret() {
  const secret = process.env.CONVEX_AUTH_BRIDGE_SECRET
  if (!secret) throw new Error('CONVEX_AUTH_BRIDGE_SECRET is required')
  return secret
}

/**
 * Convex functions are published apart from the app, so this app can run for a while
 * against a deployment that does not have rowBatch yet. An empty batch tells.
 */
async function isBatchAvailable() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL ?? ''
  if (availableFor === url) return true
  if (Date.now() < unavailableUntil) return false
  try {
    await getConvexHttpClient().mutation(applyRef, { secret: bridgeSecret(), operations: [] })
    availableFor = url
    return true
  } catch (error) {
    console.warn('[row-batch] rowBatch:apply is not deployed, writing one row at a time', error)
    unavailableUntil = Date.now() + UNAVAILABLE_RECHECK_MS
    return false
  }
}

function toWire(operation: RowOperation) {
  return operation.op === 'put'
    ? {
        op: 'put' as const,
        table: operation.table,
        legacyId: String(operation.row.id),
        row: prepareConvexRow(operation.row, operation.table, String(operation.row.id)),
      }
    : { op: 'delete' as const, table: operation.table, legacyId: operation.id }
}

/** Nothing of a batch is stored when Convex refuses it for being too much, so it is sent again. */
async function applyBatch(batch: RowOperation[]) {
  const request = { secret: bridgeSecret(), operations: batch.map(toWire) }
  for (let pauses = 0; ; pauses += 1) {
    try {
      return await getConvexHttpClient().mutation(applyRef, request)
    } catch (error) {
      if (pauses === MAX_PAUSES || !TOO_MUCH_PER_SECOND.test(String(error))) throw error
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
    }
  }
}

async function applyOneByOne(operation: RowOperation) {
  if (operation.op === 'delete') {
    await deleteConvexDocumentByLegacyId(operation.table, operation.id)
    return
  }
  // The old functions only merge, so the row is removed first to end up exactly as it comes.
  await deleteConvexDocumentByLegacyId(operation.table, String(operation.row.id))
  await upsertConvexDocumentByLegacyId(operation.table, String(operation.row.id), operation.row)
}

/**
 * Applies the operations in order, in as few transactions as possible.
 * Throws PartialWriteError with what may be already stored.
 */
export async function applyRowOperations(operations: RowOperation[]): Promise<void> {
  if (operations.length === 0) return

  const batched = await isBatchAvailable()
  if (!batched && operations.length > MAX_ONE_BY_ONE) {
    throw new Error('rowBatch:apply is not deployed. Deploy Convex to make this many changes')
  }
  const batches = batched ? splitIntoBatches(operations) : operations.map((operation) => [operation])
  const applied: RowOperation[] = []

  for (const batch of batches) {
    try {
      if (batched) await applyBatch(batch)
      else await applyOneByOne(batch[0])
    } catch (error) {
      throw new PartialWriteError([...applied, ...batch], error)
    }
    applied.push(...batch)
  }
}

export type PreviousRow = (table: string, id: string) => Row | null | undefined

/** What has to be done, last change first, to leave the rows as they were. */
export function invertOperations(applied: RowOperation[], previousRow: PreviousRow): RowOperation[] {
  return [...applied].reverse().map((operation) => {
    const id = operation.op === 'put' ? String(operation.row.id) : operation.id
    const previous = previousRow(operation.table, id)
    return previous
      ? { op: 'put', table: operation.table, row: { ...previous, id } }
      : { op: 'delete', table: operation.table, id }
  })
}

/**
 * Applies all the operations or leaves everything as it was: when a batch fails, all of them are
 * undone with the rows that previousRow remembers.
 */
export async function applyAllOrNothing(operations: RowOperation[], previousRow: PreviousRow): Promise<void> {
  try {
    await applyRowOperations(operations)
  } catch (error) {
    if (!(error instanceof PartialWriteError)) throw error
    const undo = invertOperations(error.applied, previousRow)
    // One retry: if the connection dropped for a moment, the undo is what matters most.
    await applyRowOperations(undo).catch(() => applyRowOperations(undo))
    throw error
  }
}
