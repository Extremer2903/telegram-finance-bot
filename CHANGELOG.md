# Changelog

All notable changes to this project are documented here so both the owner and future agents/maintainers can pick up cleanly.

## [v9] — 2026-12-16

### Added
- **Vietnamese word-number parsing (local, no Gemini call):** `nửa triệu`, `nửa củ`, `nửa tỷ`, `củ`/`cu` (`mười lăm củ`, `1 củ rưỡi`), `trăm hai`, `trăm rưỡi`.
- **Relative yesterday phrases:** `sáng qua`, `trưa qua`, `chiều qua`, `tối qua`, `đêm qua` (accented/unaccented, without matching `đem qua`).
- **One-tap inline buttons under each logged entry:** `Đổi danh mục` (updates both hidden `_transactions` and visible `Thu`/`Chi` tabs) and `Hoàn tác` (permission-checked exact delete by `tx.id`).
- **Quick-edit on Gemini drafts:** added second-row inline button `Đổi danh mục / Thu-Chi` to toggle income/expense or switch category without retyping.
- **`/undo` 24-hour guard:** entries older than 24 hours ask for inline confirmation (or `/undo ok`) before deletion.
- **New & extended commands:**
  - `/month [11 | 11/2026 | truoc]` and `/kdthang [month]` for past months.
  - `/recent [N]` (1–20, accurate count in heading).
  - `/tim <keyword>` (current month) and `/tim all <keyword>` (entire ledger).
  - `/ton` now shows inventory age in days and flags items aged `>= 60` days with `⏳`.
  - `/mon Mxxxx` shows full item history (capital, extra costs, partial sales, realized profit, remaining stock).
  - `/tongket` manual trigger + automated Sunday 20:00 **weekly summary** (100% local, zero external API calls) sent to all household members once per week.
  - Vietnamese command aliases: `/homnay`, `/tuan`, `/thang`, `/gannhat`, `/ngansach`, `/goiy`, `/huongdan`, `/hoantac`.
- **Anomaly detection:** alerts when a personal expense is `>= 500.000đ` and `>= 3x` the 90-day category average (requires `>= 3` prior entries; skips bills/debt/savings/gifts).
- **Daily single-write log pruning:** `store.pruneLogs(30)` prunes `_seen`, `_perf`, `_notify_log` once per day in `tickReminders` using a single `setValues()` rewrite instead of row-by-row `deleteRow()`.
- **Cross-platform tooling & CI:** `scripts/check.mjs`, `scripts/build_dist.mjs`, `proxy/test-worker.mjs`, `proxy/package.json`, `.github/workflows/ci.yml`, and `tests/test-v9-improvements.js`.

### Fixed
- **Income detection sync:** added `bán đồ`, `bán lại`, `được trả`, `trả lại` and FX-sale sentences (`bán 500 usd được 12tr5`) to `_INC_ACCENTED` / `FX_SELL_RE`; selling foreign currency without a VND amount now returns a dedicated `foreign_sell` prompt.
- **Future-date guard:** rejects future dates (`ngày mai`, upcoming `dd/mm`, future years) so `/month` and monthly budget totals stay consistent.
- **Business dates:** `/von` and `/ban` now parse dates and Vietnamese word amounts via `numberWordsToDigits` + `extractDay`.
- **Gemini photo prompt & fallback:** no longer hardcodes `type = chi` for screenshots (supports incoming bank transfers as `thu`); supports optional `GEMINI_FALLBACK_MODEL` on HTTP 404/503.
- **Budget milestone anti-spam:** strong 80%/100% alerts fire once per milestone per month and notify the other household member; subsequent expenses display a compact 1-line summary. Changing/clearing `/budget` resets the milestone.
- **Cloudflare Worker proxy security & reliability:** supports Worker Secret `WEBHOOK_SECRET` + `X-Telegram-Bot-Api-Secret-Token` header so `?k=` is never stored in DO/D1 (backwards-compatible with legacy `K_SHA256` + `?k=`); `unauthorized` replies from Apps Script are no longer silently marked `delivered`.
- **Sheets Date coercion in `_kv`:** prefixed date markers (`d:YYYY-MM-DD`) and added `Date` fallback formatting for `_kv.v` in `_readAll_`.
- **Schema cache key & cleanup:** schema cache key now includes hidden-tab count; escaped `&amp;` and removed stray `"Bot"` wording in `HELP_TEXT`; removed dead helpers (`Finbot.toInt`, `Finbot.nowMs`, `deleteVisible`) and duplicate `isAllowed` check in `07_webhook.gs`.

### Verification
- Tested on Windows with Node.js v26.15.0: `npm run check` PASS, `npm run build` PASS, `npm test` **380/380 PASS (0 fail)**, `npm run test:proxy` PASS.
- Not yet tested on live Google Sheet / Cloudflare Worker production / Telegram clients.
