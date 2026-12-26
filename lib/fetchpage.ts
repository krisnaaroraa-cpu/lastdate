export type Tier = 'direct-desktop' | 'direct-mobile' | 'direct-bot' | 'reader' | 'archive';

export type FetchResult = {
  url: string;
  tier: Tier | null;
  status: string;
  text: string;
  fetchedAt: string;
  archiveUrl?: string;
  tries: { tier: Tier; status: string; len: number }[];
};

const DESK = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MOB = 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const BOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

function toText(body: string): string {
  const b = body
    .replace(/<(script|style|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  return b
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function usable(t: string): boolean {
  if (t.length < 1500) return false;
  const low = t.toLowerCase();
  if (low.includes('enable javascript') && t.length < 3000) return false;
  const kw = (low.match(/return|refund|exchange/g) || []).length;
  return kw >= 5 && /\b\d{1,2}\s*(calendar\s+)?days?\b/i.test(low);
}

async function raw(url: string, ua: string, timeoutMs = 12000) {
  const c = new AbortController();
  const id = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': ua, accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-IN,en;q=0.9' },
      signal: c.signal,
      redirect: 'follow',
      cache: 'no-store',
    });
    const body = await r.text();
    return { status: String(r.status), body };
  } catch {
    return { status: '000', body: '' };
  } finally {
    clearTimeout(id);
  }
}

export async function fetchPage(url: string): Promise<FetchResult> {
  const tries: FetchResult['tries'] = [];
  const fetchedAt = new Date().toISOString();

  const tiers: [Tier, string][] = [
    ['direct-desktop', DESK],
    ['direct-mobile', MOB],
    ['direct-bot', BOT],
  ];
  const results = await Promise.all(tiers.map(async ([tier, ua]) => ({ tier, ...(await raw(url, ua)) })));
  for (const r of results) {
    const text = toText(r.body);
    tries.push({ tier: r.tier, status: r.status, len: text.length });
    if (usable(text)) return { url, tier: r.tier, status: r.status, text, fetchedAt, tries };
  }

  const jina = await raw('https://r.jina.ai/' + url, DESK, 20000);
  const jtext = jina.body.replace(/\s+/g, ' ').trim();
  tries.push({ tier: 'reader', status: jina.status, len: jtext.length });
  if (usable(jtext)) return { url, tier: 'reader', status: jina.status, text: jtext, fetchedAt, tries };

  const av = await raw('https://archive.org/wayback/available?url=' + encodeURIComponent(url.replace(/^https?:\/\//, '')), DESK, 10000);
  let archiveUrl: string | undefined;
  try {
    const j = JSON.parse(av.body);
    archiveUrl = j?.archived_snapshots?.closest?.url;
  } catch {}
  if (archiveUrl) {
    const arc = await raw(archiveUrl, DESK, 20000);
    const atext = toText(arc.body);
    tries.push({ tier: 'archive', status: arc.status, len: atext.length });
    if (usable(atext)) return { url, tier: 'archive', status: arc.status, text: atext, fetchedAt, archiveUrl, tries };
  }
  return { url, tier: null, status: tries[tries.length - 1]?.status ?? '000', text: '', fetchedAt, archiveUrl, tries };
}
