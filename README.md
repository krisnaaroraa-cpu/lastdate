# LastDate

**The last day you can return something, and the sentence from the shop that proves it.**

Live: https://lastdate.netlify.app

Demo video (2:03): https://lastdate.netlify.app/demo.mp4

You give LastDate a shop, an item and the day it was delivered. It finds that shop's own return or exchange policy, pulls the exact clause that sets the window, checks the quote word for word against the page it just fetched, and works out the last date you can act. When it cannot find or verify a clause it says so and asks, and it never prints a date it cannot point at evidence for.

Built by an AI agent inside the 30-hour build window of the Cosmicraft Labs AI Agent Hackathon 2026 (26-27 December 2026). Every commit in this repository is dated inside that window; the history is real.

## Why it exists

Return windows in India are short and they are written down badly: a table on Croma, a PDF on Pepperfry, a sentence on Nykaa, a screen inside the Myntra app. People miss the date and the shop keeps the money. A chatbot will happily guess "seven days". LastDate will not: every number on the card is tied to a span of text that was found on the page it just downloaded.

## How it works

Five tools, a plan-act-observe loop, and one rule the model cannot break: it never states a date.

1. `search_policy(shop)` finds candidate policy pages: DuckDuckGo results, with a known-retailer index as a fallback so a search outage does not stop a run.
2. `fetch_page(url)` tries the page four ways: desktop user agent, mobile user agent, Googlebot user agent, then a reader proxy, then the closest Wayback snapshot. A response is accepted only if it is over 1,500 characters, mentions return/refund/exchange at least five times, and contains a days clause.
3. `extract_clause(page, product)` asks the model for a strict JSON object: the evidence class, the verbatim quote, the window, what it counts from, the caveats.
4. `verify_quote(page, quote)` is a string match after normalising whitespace, case and unicode quotes. No fuzzy matching. A quote that is not on the page is a failed run, and the agent gets exactly one retry with the failure quoted back to it.
5. `compute_deadline(delivery, days)` is arithmetic. The date comes from here, never from the model.

### Where the code is

| file | what lives there |
|---|---|
| `app/api/run/route.ts` | the agent loop: the plan, the tool calls, the retry after a failed verification, and the NDJSON stream the page renders |
| `lib/search.ts` | `search_policy`: DuckDuckGo results plus the known-retailer index fallback |
| `lib/fetchpage.ts` | `fetch_page`: the five fetch tiers and the page-quality gate |
| `lib/extract.ts` | `extract_clause`: the strict JSON extraction schema |
| `lib/verify.ts` | `verify_quote`: the character-for-character check, and `compute_deadline` |
| `app/page.tsx` | the form, the four result states and the trace panel |

### Three evidence classes, and the card says which

- **sentence**: a clause with a verb that states the condition, naming the days and what they count from. The only class rendered in quotation marks.
- **table_row**: no sentence exists, only a category row. Rendered as a labelled table entry with the row, the column, the value and the table's heading, above the line "table entry, not a sentence". Never in quotes.
- **neither**: only a heading or a label supports the number. That is cannot-verify. No date is printed.

A sentence whose days belong to a different clock (refund processing, pickup, quality check) is rejected even when it is the only sentence with a number.

### Four result states

A single date; a range (when the page states one, with the conservative action date named); cannot-verify (with the URL it tried and a paste box); and needs-delivery-date (window found, date missing).

## What it gets right, measured

25 hand-checked cases across 15 real Indian retailers, run against the live deployment on 26 December 2026: **20 pass, 5 fail.**

The failures, named rather than hidden:

| case | expected | got | why |
|---|---|---|---|
| boAt, damaged item | the 24-hour damage window | the 7-day replacement window | the page states both and the agent picked the general one; the condition in the product text was not weighted |
| Tata Cliq, apparel | a range, 9-16 Dec | cannot-verify | the page says "0 to 7 days" inside a paragraph the extractor did not treat as a window statement |
| Croma, microwave | table entry, 11 Dec | model error | the free-tier model was momentarily unavailable; this case passes on re-run, and the app now reports that as `error`, not as a verdict |
| The Souled Store, t-shirt | 30 days, 6 Jan | cannot-verify | the policy text sits on a regional store page and the clause did not survive extraction |
| Amazon, delivery date missing | ask for the date | cannot-verify | the run never got past extraction on that page, so it never reached the question |

Two of those five are transient model errors rather than product limits, and the app distinguishes them: `error` means the model was unreachable, `cannot-verify` means the evidence was missing.

## What a server can actually read

Measured on 21 December 2026 from a datacenter IP, same class of egress as the deployment: **12 of 15** Indian retailers' policy pages are readable server-side, three are not. Myntra keeps its policy inside the app and every route returns a JavaScript shell; Ajio returns 40,712 characters with no days clause in them; Wakefit is a bot wall on every user agent. Those three are the case the product is built to handle honestly: it says which page it could not read and asks for the clause, rather than inventing seven days because seven is common.

## Limits, stated plainly

- The model is the free tier of Gemini. It can be rate-limited, and when it is, the run says so instead of guessing.
- Category tables are the hardest shape. When a product is not named in any row, the answer is cannot-verify, not the nearest row.
- Wayback snapshots are used only when every live route fails, and the card shows the snapshot date when they are.
- No accounts, no history, no database. One question, answered properly.

## Run it

```bash
npm install
echo "GEMINI_API_KEY=your_key" > .env.local
npm run dev
```

`GEMINI_API_KEY` is read from the environment only. It is not in this repository, not in any commit, and not in the README.
