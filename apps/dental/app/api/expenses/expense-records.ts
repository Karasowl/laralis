import { NextResponse } from 'next/server'
import { getTranslations } from 'next-intl/server'
import { z, type ZodError } from 'zod'
import { idFrom } from '@/app/api/assets/sent-id'
import { expenseDbSchema, newExpenseSchema, type ExpenseFilters } from '@/lib/types/expenses'
import {
  deleteConvexDocumentByLegacyId,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { buysSupply, isInStock, matchesExpenseFilters, newestFirst, waitsForArrival } from './expense-filters'
import { campaignsAfterEdit, findLinkError, getClinicRecord, resolveCategory } from './expense-links'
import { dueDateAfterEdit, firstDueDate, keepsRepetition } from './recurrence'
import { buysTheSame, movePurchasedStock, paysTheSame, refreshLastPurchase } from './supply-inventory'

type ImportedRecord = Record<string, any>

function normalizeConvexRecord(row: ImportedRecord | null | undefined) {
  if (!row) return null
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

function byId(rows: ImportedRecord[]) {
  return new Map(
    rows.flatMap((row) => {
      const ids = [row.id, row.legacyId].filter(Boolean).map((id) => String(id))
      return ids.map((id) => [id, row] as const)
    })
  )
}

async function refuse(messageKey: string, status = 400, details?: unknown) {
  const t = await getTranslations()
  return NextResponse.json({ error: t(messageKey), details }, { status })
}

const notFound = () => refuse('expenses.validation.expenseNotFound', 404)

function invalidInput(error: ZodError) {
  // The messages of the schema are translation keys, the ones that zod writes are not
  const key = error.issues.map((issue) => issue.message).find((message) => message.startsWith('expenses.'))
  return refuse(key ?? 'expenses.validation.invalidData', 400, error.flatten())
}

export async function getExpensesFromConvex(clinicId: string, filters: ExpenseFilters) {
  const [expenses, supplies, assets] = await Promise.all([
    listConvexDocumentsByClinic('expenses', clinicId) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('supplies', clinicId) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('assets', clinicId) as Promise<ImportedRecord[]>,
  ])
  const suppliesById = byId(supplies)
  const assetsById = byId(assets)
  const expensesById = byId(expenses)

  return expenses
    .filter((row) => matchesExpenseFilters(row, filters))
    .sort(newestFirst)
    .map((row) => ({
      ...normalizeConvexRecord(row),
      parent_deleted: Boolean(row.parent_expense_id) && !expensesById.has(String(row.parent_expense_id)),
      supply: row.related_supply_id ? normalizeConvexRecord(suppliesById.get(String(row.related_supply_id))) : null,
      asset: row.related_asset_id ? normalizeConvexRecord(assetsById.get(String(row.related_asset_id))) : null,
    }))
}

export async function getExpenseFromConvex(expenseId: string, clinicId: string): Promise<ImportedRecord | null> {
  const row = await getClinicRecord('expenses', expenseId, clinicId)
  if (!row) return null

  const [supply, asset] = await Promise.all([
    getClinicRecord('supplies', row.related_supply_id, clinicId),
    getClinicRecord('assets', row.related_asset_id, clinicId),
  ])

  return {
    ...normalizeConvexRecord(row),
    supply: normalizeConvexRecord(supply),
    asset: normalizeConvexRecord(asset),
  }
}

/** The expenses that a recurring one already created */
async function createdBy(expenseId: string, clinicId: string) {
  const expenses = await listConvexDocumentsByClinic('expenses', clinicId) as ImportedRecord[]
  return expenses.filter((row) => row.parent_expense_id === expenseId)
}

async function lastCreatedDate(expenseId: string, clinicId: string): Promise<string | null> {
  const dates = (await createdBy(expenseId, clinicId)).map((row) => String(row.expense_date))
  return dates.sort().pop() ?? null
}

/** One month takes the place of the recurring expense that was deleted, so its months are never created twice */
async function takePlaceOf(formerParent: string, expenseId: string, clinicId: string) {
  const months = (await createdBy(formerParent, clinicId)).map((row) => String(row.id || row.legacyId))
  await Promise.all(months.filter((id) => id !== expenseId).map((id) =>
    patchConvexDocumentByLegacyId('expenses', id, { parent_expense_id: expenseId, updated_at: new Date().toISOString() })))
}

export async function createExpenseInConvex(clinicId: string, rawBody: Record<string, unknown>) {
  // The person saves again when the answer got lost on the way, and that expense is already here
  const sentId = z.string().uuid().safeParse(rawBody.id).data
  const known = sentId ? await getConvexDocumentByLegacyId('expenses', sentId) as ImportedRecord | null : null
  if (known?.clinic_id === clinicId) return NextResponse.json({ data: normalizeConvexRecord(known) })

  const { amount_pesos, ...bodyWithoutPesos } = rawBody
  let normalizedAmountCents = typeof rawBody.amount_cents === 'number' ? Math.round(rawBody.amount_cents) : undefined
  if (typeof amount_pesos === 'number') {
    normalizedAmountCents = Math.round(amount_pesos * 100)
  }

  const validationResult = newExpenseSchema.safeParse({ ...bodyWithoutPesos, amount_cents: normalizedAmountCents })
  if (!validationResult.success) return invalidInput(validationResult.error)

  const {
    create_asset,
    asset_name,
    asset_useful_life_years,
    amount_cents,
    ...expenseData
  } = validationResult.data

  const linkError = await findLinkError(clinicId, expenseData)
  if (linkError) return refuse(linkError)

  const category = await resolveCategory(clinicId, validationResult.data)
  if (!category) return refuse('expenses.validation.categoryNotFound')

  const now = new Date().toISOString()
  const amountCents = amount_cents || 0
  const expenseId = sentId && !known ? sentId : crypto.randomUUID()
  let assetId: string | null = null

  if (create_asset && asset_name && asset_useful_life_years) {
    assetId = idFrom(`asset:${expenseId}`)
    await upsertConvexDocumentByLegacyId('assets', assetId, {
      id: assetId,
      clinic_id: clinicId,
      name: asset_name,
      category: expenseData.subcategory || expenseData.category,
      is_active: true,
      purchase_price_cents: amountCents,
      purchase_date: expenseData.expense_date,
      depreciation_months: asset_useful_life_years * 12,
      depreciation_years: asset_useful_life_years,
      // Lara still reads these names
      acquisition_cost_cents: amountCents,
      useful_life_years: asset_useful_life_years,
      acquisition_date: expenseData.expense_date,
      created_at: now,
      updated_at: now,
    })
  }
  const boxes = await movePurchasedStock(clinicId, null, expenseData, expenseId)

  // It is stored last and complete, so finding it means that nothing is missing
  const expense = {
    ...expenseData,
    id: expenseId,
    amount_cents: amountCents,
    ...category,
    clinic_id: clinicId,
    ...(assetId && { related_asset_id: assetId }),
    ...boxes,
    auto_processed: Boolean(boxes.portions_per_presentation || assetId),
    next_recurrence_date: firstDueDate(expenseData),
    created_at: now,
    updated_at: now,
  }
  await upsertConvexDocumentByLegacyId('expenses', expenseId, expense)
  if (boxes.portions_per_presentation) await refreshLastPurchase(clinicId, [expenseData.related_supply_id])

  return NextResponse.json({ data: expense }, { status: 201 })
}

export async function updateExpenseInConvex(expenseId: string, clinicId: string, rawBody: Record<string, unknown>) {
  const currentExpense = await getExpenseFromConvex(expenseId, clinicId)
  if (!currentExpense) return notFound()

  const { amount_pesos, ...bodyWithoutPesos } = rawBody
  let amountCents = typeof rawBody.amount_cents === 'number' ? Math.round(rawBody.amount_cents) : undefined
  if (typeof amount_pesos === 'number') {
    amountCents = Math.round(amount_pesos * 100)
  }

  const validationResult = expenseDbSchema.partial().safeParse(
    amountCents === undefined ? bodyWithoutPesos : { ...bodyWithoutPesos, amount_cents: amountCents }
  )
  if (!validationResult.success) return invalidInput(validationResult.error)

  const {
    create_asset,
    asset_name,
    asset_useful_life_years,
    ...restUpdateData
  } = validationResult.data
  const updateData = restUpdateData as ImportedRecord
  void create_asset
  void asset_name
  void asset_useful_life_years

  const linkError = await findLinkError(clinicId, updateData, currentExpense)
  if (linkError) return refuse(linkError)

  const category = await resolveCategory(clinicId, updateData, currentExpense)
  if (!category) return refuse('expenses.validation.categoryNotFound')
  Object.assign(updateData, category)
  const campaigns = await campaignsAfterEdit(clinicId, currentExpense, updateData)
  if ('error' in campaigns) return refuse(campaigns.error)
  Object.assign(updateData, campaigns.link)

  const nextExpense = { ...currentExpense, ...updateData }
  // The recurring expense that created it was deleted, and from now on it repeats by itself
  const parentId = !currentExpense.is_recurring && nextExpense.is_recurring ? currentExpense.parent_expense_id : null
  const formerParent = parentId && !(await getExpenseFromConvex(parentId, clinicId)) ? parentId : null
  if (formerParent) {
    await takePlaceOf(formerParent, expenseId, clinicId)
    updateData.parent_expense_id = null
    if (!isInStock(currentExpense)) updateData.portions_per_presentation = 0
  }
  updateData.next_recurrence_date = keepsRepetition(currentExpense, nextExpense)
    ? currentExpense.next_recurrence_date ?? null
    : dueDateAfterEdit(currentExpense, nextExpense, await lastCreatedDate(expenseId, clinicId))
  updateData.updated_at = new Date().toISOString()

  if (!buysTheSame(currentExpense, nextExpense) && waitsForArrival(currentExpense)) {
    updateData.arrival_pending = buysSupply(nextExpense)
  } else if (!buysTheSame(currentExpense, nextExpense)) {
    const boxes = await movePurchasedStock(clinicId, currentExpense, nextExpense)
    Object.assign(updateData, boxes)
    updateData.auto_processed = Boolean(boxes.portions_per_presentation || currentExpense.related_asset_id)
  }

  await patchConvexDocumentByLegacyId('expenses', expenseId, updateData)
  if (!buysTheSame(currentExpense, nextExpense) || !paysTheSame(currentExpense, nextExpense)) {
    await refreshLastPurchase(clinicId, [currentExpense.related_supply_id, nextExpense.related_supply_id])
  }

  const updatedExpense = await getExpenseFromConvex(expenseId, clinicId)
  return NextResponse.json({ data: updatedExpense })
}

/** The boxes of a repeated purchase arrived, so now they enter the stock. Saying it twice adds them once. */
export async function confirmArrivalInConvex(expenseId: string, clinicId: string) {
  const expense = await getExpenseFromConvex(expenseId, clinicId)
  if (!expense) return notFound()

  if (waitsForArrival(expense)) {
    if (!expense.supply) return refuse('expenses.validation.supplyNotFound')
    const boxes = await movePurchasedStock(clinicId, null, expense, expenseId)
    const updated_at = new Date().toISOString()
    await patchConvexDocumentByLegacyId('expenses', expenseId, { ...boxes, auto_processed: true, arrival_pending: false, updated_at })
    await refreshLastPurchase(clinicId, [expense.related_supply_id])
  }
  return NextResponse.json({ data: await getExpenseFromConvex(expenseId, clinicId) })
}

export async function deleteExpenseInConvex(expenseId: string, clinicId: string) {
  const expense = await getExpenseFromConvex(expenseId, clinicId)
  if (!expense) return notFound()

  await movePurchasedStock(clinicId, expense, null)
  await deleteConvexDocumentByLegacyId('expenses', expenseId)
  await refreshLastPurchase(clinicId, [expense.related_supply_id])
  return NextResponse.json({ message: 'Expense deleted successfully' })
}
