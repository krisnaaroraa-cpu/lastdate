export type Candidate = { url: string; title: string; why: string };

const SEED: Record<string, string> = {
  croma: 'https://www.croma.com/cancellation-and-return',
  flipkart: 'https://stories.flipkart.com/flipkart-product-returns-process',
  amazon: 'https://www.amazon.in/gp/help/customer/display.html?nodeId=202111910',
  nykaa: 'https://www.nykaa.com/cancellation-policy/lp',
  decathlon: 'https://www.decathlon.in/shop/decathlon-return-policy',
  lenskart: 'https://www.lenskart.com/refund-exchange',
  boat: 'https://www.boat-lifestyle.com/pages/return-policy',
  'the souled store': 'https://www.thesouledstore.com/policies/refund-policy',
  firstcry: 'https://www.firstcry.com/returnpolicy',
  tatacliq: 'https://www.tatacliq.com/returns-policy',
  pepperfry: 'https://ii1.pepperfry.com/media/downloads/Easy_Returns_Policy1.pdf',
  reliancedigital: 'https://www.reliancedigital.in/c/cancellation-and-return-policy',
  'reliance digital': 'https://www.reliancedigital.in/c/cancellation-and-return-policy',
  wakefit: 'https://www.wakefit.co/returns-and-refund',
  myntra: 'https://www.myntra.com/faqs',
  ajio: 'https://www.ajio.com/return-refund-policy',
};

function seedLookup(shop: string): Candidate[] {
  const key = shop.toLowerCase().trim();
  for (const k of Object.keys(SEED)) {
    if (key.includes(k)) return [{ url: SEED[k], title: `${shop} return policy`, why: 'known retailer index' }];
  }
  return [];
}

export async function searchPolicy(shop: string): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const q = encodeURIComponent(`${shop} return policy india`);
  try {
    const r = await fetch('https://html.duckduckgo.com/html/?q=' + q, {
      headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36' },
      cache: 'no-store',
    });
    const html = await r.text();
    const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) && out.length < 4) {
      let href = m[1];
      const dec = decodeURIComponent(href.replace(/^\/\/duckduckgo\.com\/l\/\?uddg=/, ''));
      href = dec.startsWith('http') ? dec : href;
      const title = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (/return|refund|policy|faq/i.test(title + href) && !/duckduckgo/.test(href)) {
        out.push({ url: href, title, why: 'search result' });
      }
    }
  } catch {}
  if (out.length === 0) out.push(...seedLookup(shop));
  return out.slice(0, 4);
}
