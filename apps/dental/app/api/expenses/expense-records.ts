import { NextResponse } from 'next/server'
import { expenseDbSchema, type ExpenseFilters } from '@/lib/types/expenses'
import {
  deleteConvexDocumentByLegacyId,
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { portionsPerPresentation } from './supply-inventory'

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

function calculateNextRecurrenceDate(expenseData: Record<string, any>, currentExpense?: Record<string, any>) {
  const isRecurring = expenseData.is_recurring ?? currentExpense?.is_recurring
  const recurrenceInterval = expenseData.recurrence_interval ?? currentExpense?.recurrence_interval
  const expenseDate = expenseData.expense_date ?? currentExpense?.expense_date
  const recurrenceDay = expenseData.recurrence_day ?? currentExpense?.recurrence_day

  if (!isRecurring || !recurrenceInterval || !expenseDate) return null

  const baseDate = new Date(expenseDate)
  const dayToUse = recurrenceDay || baseDate.getDate()

  switch (recurrenceInterval) {
    case 'weekly':
      baseDate.setDate(baseDate.getDate() + 7)
      break
    case 'monthly': {
      baseDate.setMonth(baseDate.getMonth() + 1)
      const lastDayOfMonth = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0).getDate()
      baseDate.setDate(Math.min(dayToUse, lastDayOfMonth))
      break
    }
    case 'yearly':
      baseDate.setFullYear(baseDate.getFullYear() + 1)
      break
    default:
      return null
  }

  return baseDate.toISOString().split('T')[0]
}

async function resolveConvexExpenseCategory(categoryId: string | null | undefined, category: string | null | undefined) {
  const categories = await listConvexTable('categories', 2000) as ImportedRecord[]

  if (categoryId && !category) {
    const found = categories.find((row) => row.id === categoryId || row.legacyId === categoryId)
    return {
      category_id: categoryId,
      category: found?.display_name || found?.name || category || null,
    }
  }

  if (!categoryId && category) {
    const normalizedCategory = category.trim().toLowerCase()
    const found = categories.find((row) => {
      return (
        row.entity_type === 'expense' &&
        row.is_system === true &&
        !row.clinic_id &&
        !row.parent_id &&
        [row.display_name, row.name].filter(Boolean).some((value) => String(value).trim().toLowerCase() === normalizedCategory)
      )
    })

    if (!found) return null

    return {
      category_id: found.id || found.legacyId,
      category: found.display_name || found.name || category,
    }
  }

  return {
    category_id: categoryId || null,
    category: category || null,
  }
}

export async function getExpensesFromConvex(clinicId: string, filters: ExpenseFilters) {
  const [expenses, supplies, assets] = await Promise.all([
    listConvexDocumentsByClinic('expenses', clinicId, 3000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('supplies', clinicId, 1000) as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('assets', clinicId, 1000) as Promise<ImportedRecord[]>,
  ])
  const suppliesById = byId(supplies)
  const assetsById = byId(assets)

  return expenses
    .filter((row) => {
      if (filters.category && row.category !== filters.category) return false
      if (filters.subcategory && row.subcategory !== filters.subcategory) return false
      if (filters.vendor && !String(row.vendor || '').toLowerCase().includes(filters.vendor.toLowerCase())) return false
      if (filters.start_date && String(row.expense_date || '') < filters.start_date) return false
      if (filters.end_date && String(row.expense_date || '') > filters.end_date) return false
      if (filters.min_amount && Number(row.amount_cents || 0) < filters.min_amount) return false
      if (filters.max_amount && Number(row.amount_cents || 0) > filters.max_amount) return false
      if (filters.is_recurring !== undefined && row.is_recurring !== filters.is_recurring) return false
      if (filters.auto_processed !== undefined && row.auto_processed !== filters.auto_processed) return false
      return true
    })
    .sort((a, b) => String(b.expense_date || '').localeCompare(String(a.expense_date || '')))
    .map((row) => ({
      ...normalizeConvexRecord(row),
      supply: row.related_supply_id ? normalizeConvexRecord(suppliesById.get(String(row.related_supply_id))) : null,
      asset: row.related_asset_id ? normalizeConvexRecord(assetsById.get(String(row.related_asset_id))) : null,
    }))
}

export async function getExpenseFromConvex(expenseId: string, clinicId: string): Promise<ImportedRecord | null> {
  const row = await getConvexDocumentByLegacyId('expenses', expenseId) as ImportedRecord | null
  if (!row || row.clinic_id !== clinicId) return null

  const [supply, asset] = await Promise.all([
    row.related_supply_id ? getConvexDocumentByLegacyId('supplies', row.related_supply_id) as Promise<ImportedRecord | null> : Promise.resolve(null),
    row.related_asset_id ? getConvexDocumentByLegacyId('assets', row.related_asset_id) as Promise<ImportedRecord | null> : Promise.resolve(null),
  ])

  return {
    ...normalizeConvexRecord(row),
    supply: normalizeConvexRecord(supply),
    asset: normalizeConvexRecord(asset),
  }
}

export async function createExpenseInConvex(clinicId: string, rawBody: Record<string, unknown>) {
  const { amount_pesos, ...bodyWithoutPesos } = rawBody
  let normalizedAmountCents = typeof rawBody.amount_cents === 'number' ? Math.round(rawBody.amount_cents) : undefined
  if (typeof amount_pesos === 'number') {
    normalizedAmountCents = Math.round(amount_pesos * 100)
  }

  const validationResult = expenseDbSchema.safeParse({ ...bodyWithoutPesos, amount_cents: normalizedAmountCents })
  if (!validationResult.success) {
    return NextResponse.json(
      { error: 'Invalid input', details: validationResult.error.flatten() },
      { status: 400 }
    )
  }

  const {
    create_asset,
    asset_name,
    asset_useful_life_years,
    category_id,
    amount_cents,
    ...expenseData
  } = validationResult.data

  const categoryResolution = await resolveConvexExpenseCategory(category_id, expenseData.category)
  if (!categoryResolution && expenseData.category) {
    return NextResponse.json(
      { error: 'Invalid category', details: `Category "${expenseData.category}" not found in system categories` },
      { status: 400 }
    )
  }

  const now = new Date().toISOString()
  const amountCents = amount_cents || 0
  const expenseId = crypto.randomUUID()
  let expense = {
    ...expenseData,
    id: expenseId,
    amount_cents: amountCents,
    category: categoryResolution?.category || expenseData.category,
    category_id: categoryResolution?.category_id || category_id || null,
    clinic_id: clinicId,
    next_recurrence_date: calculateNextRecurrenceDate(expenseData),
    created_at: now,
    updated_at: now,
  } as ImportedRecord

  await upsertConvexDocumentByLegacyId('expenses', expenseId, expense)

  if (create_asset && asset_name && asset_useful_life_years) {
    const assetId = crypto.randomUUID()
    const asset = {
      id: assetId,
      clinic_id: clinicId,
      name: asset_name,
      category: expenseData.subcategory || expenseData.category,
      acquisition_cost_cents: amountCents,
      useful_life_years: asset_useful_life_years,
      acquisition_date: expenseData.expense_date,
      created_at: now,
      updated_at: now,
    }
    await upsertConvexDocumentByLegacyId('assets', assetId, asset)
    expense = {
      ...expense,
      related_asset_id: assetId,
      auto_processed: true,
      updated_at: now,
    }
    await patchConvexDocumentByLegacyId('expenses', expenseId, expense)
  }

  if (expenseData.related_supply_id && expenseData.quantity) {
    const supply = await getConvexDocumentByLegacyId('supplies', expenseData.related_supply_id) as ImportedRecord | null
    if (supply) {
      const totalPortions = expenseData.quantity * portionsPerPresentation(supply)
      const updatedSupply = {
        stock_quantity: (Number(supply.stock_quantity) || 0) + totalPortions,
        last_purchase_price_cents: Math.round(amountCents / expenseData.quantity),
        last_purchase_date: expenseData.expense_date,
        updated_at: now,
      }
      await patchConvexDocumentByLegacyId('supplies', expenseData.related_supply_id, updatedSupply)
      expense = {
        ...expense,
        auto_processed: true,
        updated_at: now,
      }
      await patchConvexDocumentByLegacyId('expenses', expenseId, expense)
    }
  }

  return NextResponse.json({ data: expense }, { status: 201 })
}

export async function updateExpenseInConvex(expenseId: string, clinicId: string, rawBody: Record<string, unknown>) {
  const currentExpense = await getExpenseFromConvex(expenseId, clinicId)
  if (!currentExpense) {
    return NextResponse.json({ error: 'Expense not found' }, { status: 404 })
  }

  const { amount_pesos, ...bodyWithoutPesos } = rawBody
  let amountCents = typeof rawBody.amount_cents === 'number' ? Math.round(rawBody.amount_cents) : undefined
  if (typeof amount_pesos === 'number') {
    amountCents = Math.round(amount_pesos * 100)
  }

  const validationResult = expenseDbSchema.partial().safeParse({ ...bodyWithoutPesos, amount_cents: amountCents })
  if (!validationResult.success) {
    return NextResponse.json(
      { error: 'Invalid input', details: validationResult.error.flatten() },
      { status: 400 }
    )
  }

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

  const categoryResolution = await resolveConvexExpenseCategory(updateData.category_id, updateData.category)
  if (!categoryResolution && updateData.category) {
    return NextResponse.json(
      { error: 'Invalid category', details: `Category "${updateData.category}" not found in system categories` },
      { status: 400 }
    )
  }
  if (categoryResolution?.category_id) updateData.category_id = categoryResolution.category_id
  if (categoryResolution?.category) updateData.category = categoryResolution.category

  updateData.next_recurrence_date = updateData.is_recurring === false
    ? null
    : calculateNextRecurrenceDate(updateData, currentExpense) ?? currentExpense.next_recurrence_date ?? null
  updateData.updated_at = new Date().toISOString()

  if (updateData.related_supply_id || updateData.quantity) {
    const oldSupplyId = currentExpense.related_supply_id
    const newSupplyId = updateData.related_supply_id || currentExpense.related_supply_id
    const oldQuantity = currentExpense.quantity || 0
    const newQuantity = updateData.quantity || currentExpense.quantity || 0

    if (oldSupplyId !== newSupplyId || oldQuantity !== newQuantity) {
      if (oldSupplyId && oldQuantity > 0) {
        const oldSupply = await getConvexDocumentByLegacyId('supplies', oldSupplyId) as ImportedRecord | null
        if (oldSupply) {
          const oldPortions = oldQuantity * portionsPerPresentation(oldSupply)
          await patchConvexDocumentByLegacyId('supplies', oldSupplyId, {
            stock_quantity: Math.max(0, (Number(oldSupply.stock_quantity) || 0) - oldPortions),
            updated_at: new Date().toISOString(),
          })
        }
      }

      if (newSupplyId && newQuantity > 0) {
        const newSupply = await getConvexDocumentByLegacyId('supplies', newSupplyId) as ImportedRecord | null
        if (newSupply) {
          const newPortions = newQuantity * portionsPerPresentation(newSupply)
          const pricePerUnit = Math.round(Number(updateData.amount_cents || currentExpense.amount_cents || 0) / newQuantity)
          await patchConvexDocumentByLegacyId('supplies', newSupplyId, {
            stock_quantity: (Number(newSupply.stock_quantity) || 0) + newPortions,
            last_purchase_price_cents: pricePerUnit,
            last_purchase_date: updateData.expense_date || currentExpense.expense_date,
            updated_at: new Date().toISOString(),
          })
        }
      }
    }
  }

  await patchConvexDocumentByLegacyId('expenses', expenseId, updateData)
  const updatedExpense = await getExpenseFromConvex(expenseId, clinicId)
  return NextResponse.json({ data: updatedExpense })
}

export async function deleteExpenseInConvex(expenseId: string, clinicId: string) {
  const expense = await getExpenseFromConvex(expenseId, clinicId)
  if (!expense) {
    return NextResponse.json({ error: 'Expense not found' }, { status: 404 })
  }

  if (expense.related_supply_id && expense.quantity && expense.auto_processed) {
    const supply = await getConvexDocumentByLegacyId('supplies', expense.related_supply_id) as ImportedRecord | null
    if (supply) {
      const portions = expense.quantity * portionsPerPresentation(supply)
      await patchConvexDocumentByLegacyId('supplies', expense.related_supply_id, {
        stock_quantity: Math.max(0, (Number(supply.stock_quantity) || 0) - portions),
        updated_at: new Date().toISOString(),
      })
    }
  }

  await deleteConvexDocumentByLegacyId('expenses', expenseId)
  return NextResponse.json({ message: 'Expense deleted successfully' })
}
