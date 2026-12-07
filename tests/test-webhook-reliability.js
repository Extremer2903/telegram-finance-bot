'use strict';

// Webhook must never ack (body `ok`) an update it did not handle: finbot-proxy turns any other body into 502.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, telegramUpdate, postEvent, visibleRows } = require('./helpers');

const SECRET = 'test-webhook-secret';
const sends = (mocks) => mocks.fetches.filter((f) => /sendMessage/.test(f.url));

function breakSheetOpen(ctx, times) {
  const orig = ctx.Finbot.Store.open;
  let left = times;
  ctx.Finbot.Store.open = function () {
    if (left > 0) {
      left--;
      throw new Error('Service Spreadsheets timed out');
    }
    return orig.apply(this, arguments);
  };
}

describe('webhook reliability', () => {
  it('missing token answers no_token and records nothing', () => {
    const { ctx, mocks, store } = make();
    delete mocks.properties.TELEGRAM_TOKEN;
    delete mocks.properties.TELEGRAM_BOT_TOKEN;
    const out = ctx.doPost(postEvent(SECRET, telegramUpdate(300, 'ăn trưa 50k')));
    assert.equal(out.content, 'no_token');
    assert.equal(visibleRows(store, 'Chi').length, 0);
    assert.equal(store.hasSeen(300), false);
  });

  it('sheet error before handling answers retry, then the resend is processed once', () => {
    const { ctx, mocks, store } = make();
    breakSheetOpen(ctx, 1);
    const ev = postEvent(SECRET, telegramUpdate(301, 'ăn trưa 160k'));
    assert.equal(ctx.doPost(ev).content, 'retry');
    assert.equal(store.hasSeen(301), false);
    assert.equal(sends(mocks).length, 0);
    assert.equal(mocks.LockService._isHeld(), false);
    assert.equal(ctx.doPost(ev).content, 'ok');
    assert.equal(visibleRows(store, 'Chi').length, 1);
    assert.equal(new ctx.Finbot.Store(mocks.ss).hasSeen(301), true); // fresh instance: no read cache
    assert.equal(ctx.doPost(ev).content, 'ok');
    assert.equal(visibleRows(store, 'Chi').length, 1);
  });

  it('gives up after 3 failed attempts: tells the user once and acks', () => {
    const { ctx, mocks, store } = make();
    breakSheetOpen(ctx, 10);
    const ev = postEvent(SECRET, telegramUpdate(302, 'cafe 35k'));
    assert.equal(ctx.doPost(ev).content, 'retry');
    assert.equal(ctx.doPost(ev).content, 'retry');
    assert.equal(ctx.doPost(ev).content, 'ok');
    const sent = sends(mocks);
    assert.equal(sent.length, 1);
    assert.match(JSON.parse(sent[0].options.payload).text, /chưa xử lý được tin này/);
    assert.equal(ctx.doPost(ev).content, 'ok');
    assert.equal(sends(mocks).length, 1);
    assert.equal(visibleRows(store, 'Chi').length, 0);
  });

  it('error while marking seen after handling still acks (no duplicate row on resend)', () => {
    const { ctx, store } = make();
    const orig = ctx.Finbot.Store.prototype.markSeen;
    ctx.Finbot.Store.prototype.markSeen = function () { throw new Error('append failed'); };
    const ev = postEvent(SECRET, telegramUpdate(303, 'grab 40k'));
    assert.equal(ctx.doPost(ev).content, 'ok');
    ctx.Finbot.Store.prototype.markSeen = orig;
    assert.equal(ctx.doPost(ev).content, 'ok');
    assert.equal(visibleRows(store, 'Chi').length, 1);
  });

  it('records send_failed in _perf when Telegram rejects both HTML and plain text', () => {
    const { ctx, store } = make({ fetchHandler: (rec) => (/sendMessage/.test(rec.url) ? JSON.stringify({ ok: false, error_code: 400 }) : null) });
    const perf = [];
    store.recordPerf = (row) => perf.push(row);
    ctx.Finbot.Store.open = () => store;
    assert.equal(ctx.doPost(postEvent(SECRET, telegramUpdate(304, 'ăn sáng 30k'))).content, 'ok');
    assert.equal(perf.length, 1);
    assert.match(perf[0].detail, /send_failed/);
  });
});
