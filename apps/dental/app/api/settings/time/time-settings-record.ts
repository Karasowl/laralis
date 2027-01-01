import { workingDaysConfigSchema } from '@/lib/schemas';
import { numberFrom } from '@/lib/validation';
import { zSettingsTime } from '@/lib/zod';
import type { SettingsTime } from '@/lib/types';
import { getEffectivePattern, type WorkingDaysConfig } from '@/lib/calc/dates';

export type ImportedRecord = Record<string, any>;
export type TimeSettings = SettingsTime & { working_days_config: WorkingDaysConfig | null };
export type TimeSettingsChanges = Partial<
  Pick<TimeSettings, 'work_days' | 'hours_per_day' | 'real_pct' | 'monthly_goal_cents' | 'monthly_profit_goal_cents' | 'working_days_config'>
>;

const numberOrZero = (value: unknown): number => {
  const parsed = typeof value === 'string' && !value.trim() ? 0 : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const roundTo2 = (value: number) => Math.round(value * 100) / 100;

/** The database keeps 0.57 and the app works with 57. */
const toPercent = (value: unknown) => {
  const stored = numberOrZero(value);
  return roundTo2(stored <= 1 ? stored * 100 : stored);
};

/**
 * An old migration put Monday to Saturday in every row. Nobody chose that week, so the days per month that
 * the person wrote rule. The rows saved since then have those days in `working_days_per_month`.
 */
export function hasUnchosenWeek(row: ImportedRecord | null): boolean {
  if (!row || row.working_days_per_month != null) return false;
  const week = workingDaysConfigSchema.safeParse(row.working_days_config).data;
  return Boolean(week?.useHistorical) && !week?.detected &&
    Object.entries(week!.manual).every(([day, works]) => works === (day !== 'sunday'));
}

export function normalizeTimeSettingsRecord(row: ImportedRecord | null | undefined): TimeSettings | null {
  if (!row) return null;
  const week = workingDaysConfigSchema.safeParse(row.working_days_config);

  return {
    id: row.id,
    clinic_id: row.clinic_id,
    work_days: row.working_days_per_month ?? row.work_days,
    hours_per_day: row.hours_per_day,
    real_pct: toPercent(row.real_hours_percentage ?? row.real_pct),
    monthly_goal_cents: row.monthly_goal_cents ?? null,
    monthly_profit_goal_cents: row.monthly_profit_goal_cents ?? null,
    working_days_config: week.success && !hasUnchosenWeek(row) ? week.data : null,
    updated_at: row.updated_at,
  };
}

/**
 * Only the fields the client sent. A partial client, such as the service wizard, must not
 * erase the monthly goal or the working week.
 */
export function readTimeSettingsChanges(body: ImportedRecord): TimeSettingsChanges {
  const changes: TimeSettingsChanges = {};
  const realPct = body?.real_pct ?? body?.real_pct_decimal ?? body?.realPct;

  if (body?.work_days != null) changes.work_days = Math.round(numberFrom(body.work_days));
  if (body?.hours_per_day != null) changes.hours_per_day = roundTo2(numberFrom(body.hours_per_day));
  if (realPct != null) changes.real_pct = roundTo2(numberFrom(realPct));
  if (body?.working_days_config !== undefined) changes.working_days_config = body.working_days_config || null;
  if (body?.monthly_goal_cents !== undefined) {
    // Only an empty value or a zero clears the goal
    const value = body.monthly_goal_cents;
    const goal = value === null || value === '' ? 0 : numberFrom(value);
    changes.monthly_goal_cents = goal === 0 ? null : goal;
  }

  if (body?.monthly_profit_goal_cents !== undefined) {
    changes.monthly_profit_goal_cents = body.monthly_profit_goal_cents;
  }
  return changes;
}

/** Returns the translation key of the first problem, or null when the settings can be saved. */
export function findTimeSettingsProblem(changes: TimeSettingsChanges, stored: TimeSettings | null): string | null {
  const goals = zSettingsTime.pick({ monthly_goal_cents: true, monthly_profit_goal_cents: true });
  if (!goals.safeParse(changes).success || (changes.monthly_goal_cents && changes.monthly_profit_goal_cents)) {
    return 'time.validation.must_be_number';
  }
  const base = zSettingsTime
    .pick({ work_days: true, hours_per_day: true, real_pct: true })
    .safeParse({
      work_days: changes.work_days ?? stored?.work_days ?? undefined,
      hours_per_day: changes.hours_per_day ?? stored?.hours_per_day ?? undefined,
      real_pct: changes.real_pct ?? stored?.real_pct,
    });
  if (!base.success) return base.error.errors[0].message;

  const week = workingDaysConfigSchema.nullish().safeParse(changes.working_days_config);
  return week.success ? null : 'time.validation.week';
}

/** A week without a single working day would leave the daily goals with nothing to divide by. */
function usableWeek(week: WorkingDaysConfig | null) {
  const hasDays = (days: WorkingDaysConfig['manual']) => Object.values(days).some(Boolean);
  if (!week || hasDays(getEffectivePattern(week))) return week;
  return hasDays(week.manual) ? { ...week, useHistorical: false } : null;
}

/** Column names of both database versions, with the percentage as a decimal. */
export function toTimeSettingsColumns(changes: TimeSettingsChanges): Record<string, unknown> {
  const columns: Record<string, unknown> = {};

  if (changes.work_days !== undefined) {
    columns.work_days = changes.work_days;
    columns.working_days_per_month = changes.work_days;
  }
  if (changes.hours_per_day !== undefined) columns.hours_per_day = changes.hours_per_day;
  if (changes.real_pct !== undefined) {
    columns.real_pct = changes.real_pct / 100;
    columns.real_hours_percentage = changes.real_pct / 100;
  }
  if (changes.working_days_config !== undefined) columns.working_days_config = usableWeek(changes.working_days_config);
  if (changes.monthly_goal_cents !== undefined) columns.monthly_goal_cents = changes.monthly_goal_cents;

  if (changes.monthly_profit_goal_cents !== undefined) columns.monthly_profit_goal_cents = changes.monthly_profit_goal_cents;
  return columns;
}
