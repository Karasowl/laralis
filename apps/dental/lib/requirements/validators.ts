// Client-side validators using existing API routes
import { calculateTimeCosts } from '@/lib/calc/tiempo';
import type { GuardContext } from './index';

// What was already complete is not asked again for a while, so moving across pages stays quick
const TTL_MS = 30_000;
const FETCH_TIMEOUT_MS = 5000;
const reads = new Map<string, { at: number; answer: Promise<any> }>();

function getClinicIdCookie(): string | undefined {
  try {
    if (typeof document === 'undefined') return undefined;
    const m = document.cookie.match(/(?:^|; )clinicId=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : undefined;
  } catch {
    return undefined;
  }
}

function getClinicIdStorage(): string | undefined {
  try {
    if (typeof window === 'undefined') return undefined;
    const v = window.localStorage?.getItem('selectedClinicId');
    return v || undefined;
  } catch {
    return undefined;
  }
}

function buildUrl(
  path: string,
  clinicId?: string,
  params?: Record<string, string | number | undefined>,
  cacheKeySuffix?: string
) {
  const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
  const u = new URL(path, base);
  // Prefer explicit clinicId, then cookie, then localStorage fallback
  const cid = clinicId || getClinicIdCookie() || getClinicIdStorage();
  if (cid) u.searchParams.set('clinicId', cid);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    }
  }
  if (cacheKeySuffix) {
    u.searchParams.set('_', cacheKeySuffix);
  }
  return u.pathname + (u.search ? u.search : '');
}

/** Null when the route did not answer or this role cannot see it. */
async function request(url: string): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { credentials: 'include', signal: controller.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function read(url: string): Promise<any> {
  const known = reads.get(url);
  if (known && Date.now() - known.at < TTL_MS) return known.answer;
  const answer = request(url);
  reads.set(url, { at: Date.now(), answer });
  return answer;
}

/** Null when nobody can tell from here, because the role has no permission or there is no connection. */
export type Answer = boolean | null;

async function check(urls: string[], isComplete: (...answers: any[]) => boolean): Promise<Answer> {
  const answers = await Promise.all(urls.map(read));
  const complete = answers.includes(null) ? null : isComplete(...answers);
  // What is missing may be added at any moment, so it is asked again
  if (!complete) urls.forEach((url) => reads.delete(url));
  return complete;
}

const summaryUrl = (ctx: GuardContext) => buildUrl('/api/assets/summary', ctx.clinicId, undefined, ctx.cacheKeySuffix);
const fixedCostsUrl = (ctx: GuardContext) => buildUrl('/api/fixed-costs', ctx.clinicId, { limit: 200 }, ctx.cacheKeySuffix);

const sumOfCosts = (answer: { data?: Array<{ amount_cents: number }> }): number =>
  (answer.data || []).reduce((sum, cost) => sum + (Number(cost.amount_cents) || 0), 0);

export async function hasMonthlyDepreciation(ctx: GuardContext): Promise<Answer> {
  return check([summaryUrl(ctx)], ({ data }) =>
    Number(data?.monthly_depreciation_cents || 0) > 0 ||
    Number(data?.asset_count ?? data?.assets_count ?? 0) > 0 ||
    Number(data?.total_investment_cents || 0) > 0 ||
    Boolean(data?.minimal_asset_present || data?.no_own_equipment)
  );
}

export async function hasFixedCosts(ctx: GuardContext): Promise<Answer> {
  // Only consider explicit fixed-cost rows here. Depreciation has its own step.
  return check([fixedCostsUrl(ctx)], (fixed) => sumOfCosts(fixed) > 0);
}

export async function hasCostPerMinute(ctx: GuardContext): Promise<Answer> {
  const timeUrl = buildUrl('/api/settings/time', ctx.clinicId, undefined, ctx.cacheKeySuffix);
  return check([timeUrl, fixedCostsUrl(ctx), summaryUrl(ctx)], (time, fixed, assets) => {
    const realPct = Number(time.data?.real_pct || 0);
    const schedule = {
      workDaysPerMonth: Number(time.data?.work_days || 0),
      hoursPerDay: Number(time.data?.hours_per_day || 0),
      // Some endpoints return real_pct as decimal
      effectiveWorkPercentage: Math.max(0, Math.min(1, realPct > 1 ? realPct / 100 : realPct)),
    };
    const minutes = schedule.workDaysPerMonth * schedule.hoursPerDay * 60 * schedule.effectiveWorkPercentage;
    const monthlyCents = sumOfCosts(fixed) + Number(assets.data?.monthly_depreciation_cents || 0);
    return minutes >= 1 && calculateTimeCosts(schedule, monthlyCents).fixedPerMinuteCents > 0;
  });
}

export async function hasBreakEven(ctx: GuardContext): Promise<Answer> {
  return check(
    [buildUrl('/api/equilibrium', ctx.clinicId, undefined, ctx.cacheKeySuffix)],
    ({ data }) => Number(data?.break_even_revenue_cents || 0) > 0
  );
}

/** A clinic that already has a service can do without them: a consultation uses no material */
export async function hasAnySupply(ctx: GuardContext): Promise<Answer> {
  const supplies = await check(
    [buildUrl('/api/supplies', ctx.clinicId, { limit: 1 }, ctx.cacheKeySuffix)],
    ({ data }) => (data?.length || 0) > 0
  );
  if (supplies) return true;
  const service = await hasAnyServiceRecipe(ctx);
  return service === false ? supplies : service;
}

export async function hasAnyServiceRecipe(ctx: GuardContext): Promise<Answer> {
  // Just verify that at least one service exists.
  // Services don't need to have supplies - some services are consultation-only
  // or have minimal material costs that aren't worth tracking.
  return check(
    [buildUrl('/api/services', ctx.clinicId, { limit: 1 }, ctx.cacheKeySuffix)],
    (services) => (services?.length || 0) > 0
  );
}
