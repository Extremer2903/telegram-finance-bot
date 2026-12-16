# telegram-finance-bot

A Telegram bot that lets a household log income and expenses by typing ordinary Vietnamese sentences
("ăn trưa 50k", "nhận lương 15 triệu", "nửa triệu", "trăm hai", "15 củ", "bán 500 usd được 12tr5").
Entries land in a Google Sheet the family already owns. The bot runs on **Google Apps Script** (free),
uses **Gemini** only as a fallback parser and for receipt/transfer screenshots, and optionally sits
behind a small **Cloudflare Worker + Durable Object** queue so Telegram always gets a fast reply.

> Built by a non-programmer. The owner (an ex-HR lead in Ho Chi Minh City) specified the product and reviewed
> the results while AI coding agents wrote, tested and reviewed the code. See [How it was built](#how-it-was-built).

## Why this exists

I want to help people manage their finances more effectively and avoid being scammed by scammers who use AI.
This bot is free for everyone. Next on the roadmap is a scam check: forward a suspicious message, link or
transfer request and get a clear warning before you send money.

## Problem

Family bookkeeping apps are either too heavy to keep up or lock the data away. This bot keeps the data in a
Google Sheet, accepts free-form Vietnamese ("nửa triệu", "trăm hai", "15 củ", "tối qua"), supports several family
members, and costs nothing to host.

## Architecture

```mermaid
flowchart LR
  T[Telegram] -->|webhook| P[Cloudflare Worker proxy<br/>Durable Object queue + D1 retry log]
  P -->|ordered, batched, retried| G[Google Apps Script web app]
  G --> S[(Google Sheet)]
  G -.fallback parse / receipt photo.-> M[Gemini API, free tier]
  G -->|sendMessage| T
```

- `src/` — the Apps Script project, split into modules (`00_utils` … `07_webhook`). `npm run build`
  (or `python3 scripts/build_dist.py`) concatenates them into one `dist/Code.gs` to paste into a standalone Apps Script project.
- `proxy/worker.js` — optional Cloudflare Worker. Acknowledges Telegram immediately, then forwards updates to
  Apps Script in `update_id` order per chat, with limited parallelism and retries; Apps Script de-duplicates by
  `update_id`. Supports `X-Telegram-Bot-Api-Secret-Token` header with a Worker Secret (`WEBHOOK_SECRET`) so no secret is stored in D1/DO, plus legacy `?k=` with `K_SHA256`.
- `tests/` — Node tests that run the Apps Script code against an in-memory mock of the Apps Script services
  (`tests/mock-gas.js`). No network, no real Sheet, no Telegram. `proxy/test-worker.mjs` tests the Worker queue with an in-memory SQLite D1 stand-in.

## Features

- Free-form Vietnamese amount and date parsing (k, tr, triệu, củ, "nửa triệu", "trăm hai", "hôm qua", "tối qua", dd/mm, future-date guard, FX-sale income detection).
- Income/expense categories, essential vs. luxury classification, anomaly alert (>= 3x 90-day category average), business-expense tracking with per-item profit and inventory aging (`/ton`, `/mon`).
- One-tap inline buttons under each logged entry (`Đổi danh mục` / `Hoàn tác`), `/undo` confirmation guard for entries older than 24 hours, and quick-edit buttons (`Thu/Chi` & category picker) on Gemini drafts.
- Multiple family members with invite codes; per-user honorifics; notifications to the other member on each entry, `/undo`, and budget milestone (80%/100%, sent once per milestone per month).
- Commands (English & Vietnamese aliases): `/today` (`/homnay`), `/week` (`/tuan`), `/month [MM/YYYY]` (`/thang`), `/recent [N]` (`/gannhat`), `/tim`, `/tongket`, `/budget` (`/ngansach`), `/nhac` (reminders), `/undo` (`/hoantac`), `/advise` (`/goiy`), `/xaxi`, `/von`, `/ban`, `/kd`, `/kdthang [MM/YYYY]`, `/ton`, `/mon`, `/gan`, `/thuonghieu`, `/themthanhvien` + `/join`.
- Automated weekly summary (Sunday 20:00, 100% local, zero external API calls) sent to every household member, plus daily single-write log pruning (30-day retention on `_seen`, `_perf`, `_notify_log`).
- Gemini fallback for text the rules can't parse, and receipt/bank-transfer screenshot reading (both expense and income). The bot always asks the user to confirm before saving. Only the single message or photo is sent to Gemini, never the ledger.
- Brand dictionary for common Vietnamese shops, cafés, tech, and mechanical-keyboard/artisan brands.

## Setup

1. Create a bot with @BotFather and note the token.
2. Create a Google Sheet. Create a **standalone** Apps Script project (timezone `Asia/Ho_Chi_Minh`).
3. Run `npm run build` (or `python3 scripts/build_dist.py`), then paste `dist/Code.gs` and `dist/appsscript.json` into the project.
4. In Project Settings → Script properties, set (placeholders):

   | Property | Value |
   |---|---|
   | `TELEGRAM_TOKEN` | `<token from BotFather>` |
   | `SPREADSHEET_ID` | `<id of your Google Sheet>` |
   | `BOT_USERNAME` | `<your bot username>` |
   | `GEMINI_API_KEY` | `<optional, Gemini free-tier key>` |
   | `GEMINI_MODEL` | `<optional, override default model>` |
   | `GEMINI_FALLBACK_MODEL` | `<optional, fallback model on HTTP 404/503>` |
   | `HONORIFICS` | `<optional JSON {"<telegram user id>": "anh"}>` |

   `WEBHOOK_SECRET` is generated automatically on first run if missing.
5. Deploy → Web app (Execute as: me; access: anyone), then run `goLive('<your /exec URL>')` once from the editor.
6. Optional proxy: copy `proxy/wrangler.toml.example` to `proxy/wrangler.toml`, fill in your own values, create the D1 database and apply `proxy/schema.sql`, run `npx wrangler secret put WEBHOOK_SECRET`, then `npx wrangler deploy` and point the Telegram webhook at the Worker (using `secret_token` header).

Secrets are only ever stored in Script Properties or Worker secrets, never in this repository.

## Tests

```bash
npm run check       # cross-platform syntax check of all Apps Script modules and the Worker
npm test            # Apps Script unit & regression tests, no network
npm run test:proxy  # Cloudflare Worker + Durable Object + D1 queue tests (Node 22+)
```

## How it was built

The owner does not write code. He directed AI coding agents (developer, tester, reviewer roles) in plain
language: product rules, Vietnamese wording, what counts as essential or luxury spending, hosting limits
(free only). The agents wrote the Python prototype, ported it to Apps Script, built the mock-based test suite and the
queue proxy, and reviewed each other's work. A Cloudflare Workers + D1 full rewrite was tried first and dropped
because queue-consumer CPU time exceeded the free plan limit; the Apps Script + proxy design is the result.
Test fixtures use made-up names and IDs.

## License

MIT
