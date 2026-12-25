/**
 * Money utilities for handling currency in cents
 * All monetary values are stored and calculated as integer cents
 */

/**
 * Converts pesos to cents
 * @param pesos Amount in pesos (can have decimals)
 * @returns Amount in integer cents
 */
export function pesosToCents(pesos: number): number {
  return Math.round(pesos * 100);
}

/**
 * Converts cents to pesos
 * @param cents Amount in integer cents
 * @returns Amount in pesos with 2 decimal places
 */
export function centsToPesos(cents: number): number {
  return cents / 100;
}

/**
 * Rounds cents to the nearest step value
 * Used for price rounding to specific increments (e.g., 50 cents, 1 peso)
 * @param cents Amount in cents
 * @param stepCents Step size in cents (e.g., 50 for 0.50 peso increments)
 * @returns Rounded amount in cents
 */
export function roundToNearestStepCents(cents: number, stepCents: number): number {
  if (stepCents <= 0) {
    throw new Error('Step must be positive');
  }
  return Math.round(cents / stepCents) * stepCents;
}

/**
 * Rounds cents to a step with mode control
 * mode: 'nearest' | 'up' | 'down'
 */
export function roundToStepCents(cents: number, stepCents: number, mode: 'nearest' | 'up' | 'down' = 'nearest'): number {
  if (stepCents <= 0) throw new Error('Step must be positive');
  const q = cents / stepCents;
  if (mode === 'up') return Math.ceil(q) * stepCents;
  if (mode === 'down') return Math.floor(q) * stepCents;
  return Math.round(q) * stepCents;
}

/**
 * Currency format options
 */
export interface CurrencyFormatOptions {
  currency?: string; // ISO 4217 code: MXN, USD, COP, etc.
  locale?: string;   // e.g., es-MX, en-US
  showSymbol?: boolean; // Show currency symbol (default: true)
}

/**
 * Formats cents as currency string
 * @param cents Amount in cents
 * @param localeOrOptions Locale string OR options object for backward compatibility
 * @returns Formatted currency string
 */
export function formatCurrency(
  cents: number,
  localeOrOptions: string | CurrencyFormatOptions = 'es-MX'
): string {
  // Handle backward compatibility: string = locale only
  const options: CurrencyFormatOptions = typeof localeOrOptions === 'string'
    ? { locale: localeOrOptions }
    : localeOrOptions;

  const {
    currency = 'MXN',
    locale = 'es-MX',
    showSymbol = true
  } = options;

  // Adding zero turns -0, the opposite of having spent nothing, into 0
  const pesos = centsToPesos(cents) + 0;

  // Use Intl.NumberFormat with currency style for proper symbol placement
  const formatter = new Intl.NumberFormat(locale, {
    style: showSymbol ? 'currency' : 'decimal',
    currency: showSymbol ? currency : undefined,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return formatter.format(pesos);
}

/**
 * Calculates percentage of an amount
 * @param cents Base amount in cents
 * @param percentage Percentage as decimal (e.g., 0.15 for 15%)
 * @returns Result in cents
 */
export function calculatePercentage(cents: number, percentage: number): number {
  return Math.round(cents * percentage);
}

/**
 * Adds percentage to an amount
 * @param cents Base amount in cents
 * @param percentage Percentage as decimal (e.g., 0.15 for 15%)
 * @returns Total amount in cents
 */
export function addPercentage(cents: number, percentage: number): number {
  return cents + calculatePercentage(cents, percentage);
}

/**
 * Calculates the base amount from a total that includes a percentage
 * @param totalCents Total amount in cents
 * @param percentage Percentage as decimal (e.g., 0.15 for 15%)
 * @returns Base amount in cents
 */
export function removePercentage(totalCents: number, percentage: number): number {
  return Math.round(totalCents / (1 + percentage));
}

/**
 * Validates if a value is a valid money amount in cents
 * @param value Value to validate
 * @returns True if valid cents amount
 */
export function isValidCents(value: any): boolean {
  return Number.isInteger(value) && value >= 0;
}

/**
 * Safely adds multiple cent amounts
 * @param amounts Array of amounts in cents
 * @returns Sum in cents
 */
export function sumCents(...amounts: number[]): number {
  return amounts.reduce((sum, amount) => {
    if (!isValidCents(amount)) {
      throw new Error(`Invalid cents amount: ${amount}`);
    }
    return sum + amount;
  }, 0);
}

/**
 * Legacy function name for compatibility
 * Rounds to nearest value (in cents)
 */
export function redondearA(cents: number, stepCents: number): number {
  return roundToNearestStepCents(cents, stepCents);
}

/**
 * Alias for formatCurrency for backward compatibility
 */
export function formatMoney(
  cents: number,
  localeOrOptions: string | CurrencyFormatOptions = 'es-MX'
): string {
  return formatCurrency(cents, localeOrOptions);
}

/**
 * Parses a money string or number to cents
 * @param value String or number representing money amount
 * @returns Amount in cents
 */
export function parseMoney(value: string | number): number {
  if (typeof value === 'number') {
    return pesosToCents(value);
  }

  // Strip everything except digits, decimal separator and a leading sign,
  // then parse the integer + decimal parts SEPARATELY in integer math.
  // The previous implementation did `parseFloat(cleanValue) * 100` which
  // produces classic float drift: parseFloat('1234.56') * 100 yields
  // 123455.99999..., off by one cent after Math.round.
  const trimmed = value.replace(/[^0-9.\-]/g, '');
  if (!trimmed || trimmed === '-' || trimmed === '.' || trimmed === '-.') return 0;

  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [intPart = '0', fracPartRaw = ''] = unsigned.split('.');
  // Pad / truncate the fractional part to exactly 2 digits.
  const fracPart = (fracPartRaw + '00').slice(0, 2);

  const intDigits = intPart.replace(/[^0-9]/g, '') || '0';
  const fracDigits = fracPart.replace(/[^0-9]/g, '');

  const cents = Number(intDigits) * 100 + Number(fracDigits || '0');
  if (!Number.isFinite(cents)) return 0;
  return negative ? -cents : cents;
}

/**
 * Formats currency in compact form for chart axes
 * Uses localized abbreviations: "mil" for Spanish, "K" for English
 * @param cents Amount in cents
 * @param locale Locale for formatting (default 'es-MX')
 * @returns Compact formatted currency string
 */
export function formatCompactCurrency(
  cents: number,
  locale: string = 'es-MX'
): string {
  return formatChartAxis(centsToPesos(cents), locale);
}

/**
 * Formats currency for chart axes (value is already in pesos, not cents)
 * Uses localized abbreviations: "mil" for Spanish, "K" for English
 * @param pesos Amount in pesos (not cents)
 * @param locale Locale for formatting (default 'es-MX')
 * @returns Compact formatted currency string
 */
export function formatChartAxis(
  pesos: number,
  locale: string = 'es-MX'
): string {
  const isSpanish = locale.startsWith('es');
  const amount = Math.abs(pesos);
  // The minus sign goes before the symbol: -$47 mil
  const symbol = pesos < 0 ? '-$' : '$';

  if (amount >= 1000000) {
    return `${symbol}${(amount / 1000000).toFixed(1)}M`;
  }

  if (amount >= 1000) {
    const thousands = (amount / 1000).toFixed(amount >= 10000 ? 0 : 1);
    return isSpanish ? `${symbol}${thousands} mil` : `${symbol}${thousands}K`;
  }

  return `${symbol}${amount.toFixed(0)}`;
}

/**
 * Applies clinic price rounding configuration to a price in cents
 * @param priceCents Price in cents to round
 * @param roundingPesos Rounding value in pesos (e.g., 10 rounds to $10, $20, $30)
 * @param mode Rounding mode: 'nearest' | 'up' | 'down'
 * @returns Rounded price in cents
 * @example
 * applyPriceRounding(12345, 10) // Returns 12000 ($120 -> $120)
 * applyPriceRounding(12789, 10) // Returns 13000 ($127.89 -> $130)
 * applyPriceRounding(12345, 50) // Returns 12500 ($123.45 -> $125)
 */
export function applyPriceRounding(
  priceCents: number,
  roundingPesos: number = 10,
  mode: 'nearest' | 'up' | 'down' = 'nearest'
): number {
  if (!roundingPesos || roundingPesos <= 0) {
    return priceCents; // No rounding configured
  }

  // Convert rounding from pesos to cents
  const roundingCents = roundingPesos * 100;

  // Apply rounding
  return roundToStepCents(priceCents, roundingCents, mode);
}
