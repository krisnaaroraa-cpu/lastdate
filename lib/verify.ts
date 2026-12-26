export function normalise(s: string): string {
  return s
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function verifyQuote(pageText: string, quote: string) {
  const hay = normalise(pageText);
  const needle = normalise(quote);
  if (!needle) return { verified: false, offset: -1, context: '' };
  const at = hay.indexOf(needle);
  if (at < 0) return { verified: false, offset: -1, context: '' };
  return { verified: true, offset: at, context: hay.slice(Math.max(0, at - 90), at + needle.length + 90) };
}

export function computeDeadline(deliveryISO: string, days: number) {
  const d = new Date(deliveryISO + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  const last = new Date(d.getTime());
  last.setDate(last.getDate() + days);
  const iso = last.toISOString().slice(0, 10);
  const today = new Date();
  const daysLeft = Math.round((last.getTime() - new Date(today.toISOString().slice(0, 10) + 'T00:00:00').getTime()) / 86400000);
  return { lastDate: iso, daysLeft, arithmetic: `delivered ${deliveryISO} + ${days} days = ${iso} (day ${days} after delivery, calendar days)` };
}
