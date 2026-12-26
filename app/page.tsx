'use client';
import { useState } from 'react';

type Trace = { step: string; tool?: string; detail?: string; ok?: boolean };
type Result = any;

const fmt = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function Page() {
  const [shop, setShop] = useState('Nykaa');
  const [product, setProduct] = useState('Maybelline lipstick');
  const [delivery, setDelivery] = useState('2026-12-10');
  const [trace, setTrace] = useState<Trace[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true); setTrace([]); setResult(null);
    const res = await fetch('/api/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shop, product, delivery }) });
    if (!res.body) { setBusy(false); return; }
    const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const ev = JSON.parse(line);
        if (ev.step === 'done') setResult(ev.result); else setTrace((t) => [...t, ev]);
      }
    }
    setBusy(false);
  }

  const ev = result?.evidence;
  return (
    <div className="wrap">
      <header><h1>LastDate</h1><span className="tag">return deadlines, checked against the shop&apos;s own words</span></header>
      <div className="grid">
        <main className="card">
          <div className="row">
            <div><label>Shop</label><input value={shop} onChange={(e) => setShop(e.target.value)} /></div>
            <div><label>Delivered</label><input type="date" lang="en-IN" value={delivery} onChange={(e) => setDelivery(e.target.value)} /><div className="hint">{delivery ? `counts as ${fmt(delivery)}` : 'pick the delivery date'}</div></div>
          </div>
          <div style={{ marginBottom: 16 }}><label>What did you buy</label><input value={product} onChange={(e) => setProduct(e.target.value)} /></div>
          <button className="primary" onClick={run} disabled={busy}>{busy ? 'Working…' : 'Find my last return date'}</button>

          {result?.status === 'answer' && (<>
            <div className="deadline">
              <span className="date">{fmt(result.lastDate)}</span>
              <span className={'pill' + (result.daysLeft <= 7 ? ' warn' : '')}>{result.daysLeft >= 0 ? `${result.daysLeft} days left` : 'window closed'}</span>
            </div>
            <div className="arith">{result.arithmetic}</div>
            <Evidence ev={ev} src={result.source} />
          </>)}

          {result?.status === 'range' && (<>
            <div className="deadline">
              <span className="date">{fmt(result.earliest)} – {fmt(result.latest)}</span>
              <span className="pill warn">act by {fmt(result.actBy)}</span>
            </div>
            <div className="arith">{result.arithmetic}</div>
            <Evidence ev={ev} src={result.source} />
          </>)}

          {result?.status === 'cannot_verify' && (<>
            <div className="fail">
              <strong>I could not verify this one.</strong>
              <div className="src" style={{ marginTop: 8 }}>{result.reason}</div>
              <div className="src">tried {result.tried} · {result.failure_class}</div>
            </div>
            <p className="note">No date is shown, because I could not find the shop&apos;s own sentence for it. Paste the clause from the product page and I will check it against the page.</p>
            <textarea placeholder="Paste the return policy text here" style={{ width: '100%', minHeight: 90, padding: 12, border: '1px solid #e4e7ee', borderRadius: 10 }} />
          </>)}

          {result?.status === 'needs_delivery_date' && (<div className="fail">
            <strong>I found the window ({result.window} days), but not the delivery date.</strong>
            <div className="src">Add the delivery date above and run it again.</div>
          </div>)}

          {result && result.caveats?.length > 0 && (<p className="note"><strong>Caveats from the page:</strong> {result.caveats.join(' · ')}</p>)}
        </main>

        <aside className="card">
          <p className="hdr">Trace</p>
          <div className="trace">
            {trace.length === 0 && <div className="dim">Nothing yet. Run it.</div>}
            {trace.map((t, i) => (<div className="step" key={i}><span className="tool">{t.tool || t.step}</span>{t.detail ? <span className="dim"> {t.detail}</span> : null}{t.ok ? <span className="ok"> ✓</span> : null}</div>))}
          </div>
          <p className="note">Every step is shown. No date is printed unless the evidence behind it matched the page.</p>
        </aside>
      </div>
    </div>
  );
}

function Evidence({ ev, src }: { ev: any; src: any }) {
  if (!ev) return null;
  if (ev.class === 'table_row' && ev.row) {
    return (<div className="quote table">
      <div className="lbl">table entry, not a sentence</div>
      <table><tbody>
        <tr><td>row</td><td><b>{ev.row.label}</b></td></tr>
        <tr><td>column</td><td>{ev.row.column}</td></tr>
        <tr><td>value</td><td><b>{ev.row.value}</b></td></tr>
        <tr><td>table</td><td>{ev.row.table_heading}</td></tr>
      </tbody></table>
    </div>);
  }
  return (<>
    <div className="quote">“{ev.quote}”</div>
    <div className="src"><span className="tick">✓ verbatim</span><span>{src?.url}</span><span>·</span><span>tier {src?.tier}</span><span>·</span><span>fetched {new Date(src?.fetchedAt).toLocaleString('en-IN')}</span>{src?.archiveUrl ? <span>· archived copy</span> : null}</div>
  </>);
}
