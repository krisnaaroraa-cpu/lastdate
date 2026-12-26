export type Extraction = {
  evidence_class: 'sentence' | 'table_row' | 'none';
  quote: string | null;
  row?: { label: string; column: string; value: string; table_heading: string } | null;
  window_days: number | null;
  window_min_days: number | null;
  window_max_days: number | null;
  counted_from: 'delivery' | 'invoice' | 'order' | 'unknown';
  category_matched: string | null;
  caveats: string[];
  confidence: 'high' | 'medium' | 'low';
};

const SCHEMA = {
  type: 'object',
  properties: {
    evidence_class: { type: 'string', enum: ['sentence', 'table_row', 'none'] },
    quote: { type: 'string', nullable: true },
    row: {
      type: 'object',
      nullable: true,
      properties: {
        label: { type: 'string' },
        column: { type: 'string' },
        value: { type: 'string' },
        table_heading: { type: 'string' },
      },
    },
    window_days: { type: 'integer', nullable: true },
    window_min_days: { type: 'integer', nullable: true },
    window_max_days: { type: 'integer', nullable: true },
    counted_from: { type: 'string', enum: ['delivery', 'invoice', 'order', 'unknown'] },
    category_matched: { type: 'string', nullable: true },
    caveats: { type: 'array', items: { type: 'string' } },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
  },
  required: ['evidence_class', 'quote', 'window_days', 'counted_from', 'caveats', 'confidence'],
};

const PROMPT = `You extract one fact from a shop's return policy page: how long the buyer has to return or exchange what they bought.

Return JSON only.

1. QUOTE VERBATIM. quote must be copied character for character from the page text, one continuous span. Never paraphrase, never join fragments. If you cannot copy a span, return evidence_class "none".
2. A SENTENCE, NOT A HEADING. The quote must be a sentence with a verb stating the condition, naming the number of days and what they count from. A label like "10/30 Days Returnable" or a heading like "Know Your Returns Window" is not a quote. If only a heading or label supports the number, return "none".
3. THE RIGHT CLOCK. Reject sentences about refund processing, refund reflection, pickup scheduling, quality-check turnaround or completing a return already started. Those are not the return window.
4. TABLE ROW AS LAST RESORT. If no qualifying sentence exists and the page states the window in a table, return evidence_class "table_row" with row {label, column, value, table_heading}, and put the row text verbatim in quote.
5. CATEGORY MATCHING. If the window depends on product category, match only when the row names that category or an unambiguous parent. If the product is in no row, return "none" and say why in caveats. Never pick the nearest row.
6. RANGES STAY RANGES. For "0 to 7 days", "10/30 days", set window_min_days and window_max_days, leave window_days null. Never narrow a range or widen a number.
7. NO GUESSING. If the page does not state the window for this product, evidence_class is "none".
8. CAVEATS. Copy conditions that limit the window: exclusions, "check the product page", seller exceptions, category notes.`;

export async function extractClause(pageText: string, shop: string, product: string, retryHint?: string): Promise<Extraction> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not configured');
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const body = {
    systemInstruction: { parts: [{ text: PROMPT }] },
    contents: [
      {
        role: 'user',
        parts: [{ text: `SHOP: ${shop}\nPRODUCT: ${product}\n${retryHint ? '\nNOTE: ' + retryHint + '\n' : ''}\nPAGE TEXT:\n${pageText.slice(0, 60000)}` }],
      },
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: SCHEMA,
    },
  };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  if (!r.ok) {
    const body = await r.text();
    if (r.status === 429 || r.status >= 500) {
      await new Promise((res) => setTimeout(res, 2500));
      const r2 = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
      });
      if (r2.ok) {
        const j2 = await r2.json();
        const t2 = j2?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
        return JSON.parse(t2) as Extraction;
      }
      throw new Error(`model error ${r2.status}: ${(await r2.text()).slice(0, 160)}`);
    }
    throw new Error(`model error ${r.status}: ${body.slice(0, 160)}`);
  }
  const j = await r.json();
  const txt = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
  return JSON.parse(txt) as Extraction;
}
