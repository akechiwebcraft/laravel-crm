/** Format an integer cents amount as a whole-dollar price, e.g. 9900 → "$99". */
export function formatPrice(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

/** "MONTH" → "/mo", "YEAR" → "/yr". */
export function intervalSuffix(interval: string): string {
  return interval?.toUpperCase() === 'YEAR' ? '/yr' : '/mo';
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}
