import { searchPolicy } from '../../../lib/search';
import { fetchPage } from '../../../lib/fetchpage';
import { extractClause } from '../../../lib/extract';
import { verifyQuote, computeDeadline } from '../../../lib/verify';

export const maxDuration = 60;

type Ev = Record<string, unknown>;

function classify(f: Awaited<ReturnType<typeof fetchPage>>) {
  const anyOk = f.tries.some((t) => t.status === '200' && t.len > 1500);
  if (!anyOk) return 'blocked';
  return 'empty_shell';
}

export async function POST(req: Request) {
  const { shop, product, delivery } = await req.json();
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: Ev) => controller.enqueue(enc.encode(JSON.stringify(e) + '\n'));
      const t0 = Date.now();
      try {
        send({ step: 'start', tool: 'plan', detail: `shop="${shop}" product="${product}" delivered=${delivery}` });

        const candidates = await searchPolicy(String(shop));
        send({ step: 'search_policy', tool: 'search_policy', detail: `${candidates.length} candidate(s)`, candidates });
        if (!candidates.length) {
          send({ step: 'done', result: { status: 'cannot_verify', reason: 'no policy page found', failure_class: 'no_window_in_text', shop } });
          return controller.close();
        }

        let extraction = null as Awaited<ReturnType<typeof extractClause>> | null;
        let modelError: string | null = null;
        let page = null as Awaited<ReturnType<typeof fetchPage>> | null;
        let verified = { verified: false, offset: -1, context: '' };

        for (const cand of candidates.slice(0, 2)) {
          const f = await fetchPage(cand.url);
          send({
            step: 'fetch_page',
            tool: 'fetch_page',
            detail: `${cand.url} -> ${f.tier ?? 'no usable tier'} (${f.text.length} chars)`,
            tries: f.tries,
          });
          if (!f.tier) continue;
          page = f;
          try {
            extraction = await extractClause(f.text, String(shop), String(product));
          } catch (e) {
            modelError = (e as Error).message;
            send({ step: 'extract_clause', tool: 'extract_clause', detail: `model failed: ${modelError}` });
            break;
          }
          send({
            step: 'extract_clause',
            tool: 'extract_clause',
            detail: `${extraction.evidence_class} · window ${extraction.window_days ?? `${extraction.window_min_days}-${extraction.window_max_days}`} days · from ${extraction.counted_from}`,
            extraction,
          });
          if (extraction.evidence_class !== 'none' && extraction.quote) {
            verified = verifyQuote(f.text, extraction.quote);
            send({ step: 'verify_quote', tool: 'verify_quote', detail: verified.verified ? `exact match at offset ${verified.offset}` : 'NO MATCH', ok: verified.verified });
            if (!verified.verified) {
              try {
                const retry = await extractClause(
                  f.text, String(shop), String(product),
                  `Your previous quote was NOT found on the page: "${(extraction.quote || '').slice(0, 200)}". Copy a continuous span exactly as it appears, or return evidence_class "none".`
                );
                const v2 = retry.quote ? verifyQuote(f.text, retry.quote) : { verified: false, offset: -1, context: '' };
                send({ step: 'verify_quote', tool: 'verify_quote', detail: v2.verified ? `retry matched at offset ${v2.offset}` : 'retry did not match either', ok: v2.verified });
                extraction = retry;
                if (v2.verified) { verified = v2; break; }
              } catch {}
            }
            if (verified.verified) break;
          }
        }

        if (modelError && (!extraction || extraction.evidence_class === 'none')) {
          send({ step: 'done', result: { status: 'error', shop, reason: 'the model could not be reached right now', detail: modelError.slice(0, 200) } });
          return controller.close();
        }

        if (!page || !extraction || extraction.evidence_class === 'none' || !verified.verified) {
          const cls = page ? (extraction && extraction.evidence_class === 'none' ? 'no_window_in_text' : classify(page)) : 'blocked';
          send({
            step: 'done',
            result: {
              status: 'cannot_verify',
              shop,
              failure_class: cls,
              tried: page?.url ?? candidates[0]?.url,
              reason:
                extraction?.evidence_class === 'none'
                  ? 'the page does not state this product\'s window in a sentence or a matching row'
                  : 'no verified quote',
              caveats: extraction?.caveats ?? [],
            },
          });
          return controller.close();
        }

        const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
        const days = num(extraction.window_days);
        const minDays = num(extraction.window_min_days);
        const maxDays = num(extraction.window_max_days);
        const isRange = days === null && minDays !== null && maxDays !== null;
        if (days === null && !isRange) {
          send({ step: 'done', result: { status: 'cannot_verify', shop, failure_class: 'no_window_in_text', tried: page.url } });
          return controller.close();
        }
        if (!delivery) {
          const windowLabel = days !== null ? String(days) : `${minDays}-${maxDays}`;
          send({ step: 'done', result: { status: 'needs_delivery_date', shop, window: windowLabel } });
          return controller.close();
        }

        if (isRange) {
          const a = computeDeadline(String(delivery), minDays!);
          const b = computeDeadline(String(delivery), maxDays!);
          send({ step: 'compute_deadline', tool: 'compute_deadline', detail: `${a?.lastDate} .. ${b?.lastDate}` });
          send({
            step: 'done',
            result: {
              status: 'range',
              shop,
              product,
              earliest: a?.lastDate,
              latest: b?.lastDate,
              actBy: a?.lastDate,
              arithmetic: `delivered ${delivery} + ${minDays} days = ${a?.lastDate} · + ${maxDays} days = ${b?.lastDate} · the page states a range`,
              evidence: { class: extraction.evidence_class, quote: extraction.quote, row: extraction.row },
              source: { url: page.url, tier: page.tier, fetchedAt: page.fetchedAt, archiveUrl: page.archiveUrl },
              caveats: extraction.caveats,
              ms: Date.now() - t0,
            },
          });
          return controller.close();
        }

        const dl = computeDeadline(String(delivery), days!);
        send({ step: 'compute_deadline', tool: 'compute_deadline', detail: `${dl?.lastDate} (${dl?.daysLeft} days left)` });
        send({
          step: 'done',
          result: {
            status: 'answer',
            shop,
            product,
            lastDate: dl?.lastDate,
            daysLeft: dl?.daysLeft,
            arithmetic: dl?.arithmetic,
            evidence: { class: extraction.evidence_class, quote: extraction.quote, row: extraction.row },
            source: { url: page.url, tier: page.tier, fetchedAt: page.fetchedAt, archiveUrl: page.archiveUrl },
            caveats: extraction.caveats,
            ms: Date.now() - t0,
          },
        });
        controller.close();
      } catch (e) {
        send({ step: 'error', detail: (e as Error).message });
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } });
}
