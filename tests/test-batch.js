'use strict';

// doPost batches from the test proxy ({"batch": [...]}, one chat, update_id order) and the
// single-update body the live finbot-proxy still sends.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, telegramUpdate, postEvent, visibleRows } = require('./helpers');

const SECRET = 'test-webhook-secret';
const batch = (updates) => ({ batch: updates });
const texts = (mocks) => mocks.fetches.filter((f) => /sendMessage/.test(f.url)).map((f) => JSON.parse(f.options.payload).text);
const notes = (store) => visibleRows(store, 'Chi').map((r) => JSON.stringify(r));

function breakSheetOpen(ctx, times) {
  const orig = ctx.Finbot.Store.open;
  let left = times;
  ctx.Finbot.Store.open = function () {
    if (left > 0) { left--; throw new Error('Service Spreadsheets timed out'); }
    return orig.apply(this, arguments);
  };
}

describe('doPost single update (live finbot-proxy)', () => {
  it('still answers a plain ok and writes once', () => {
    const { ctx, store } = make();
    const ev = postEvent(SECRET, telegramUpdate(700, 'ăn trưa 50k'));
    assert.equal(ctx.doPost(ev).content, 'ok');
    assert.equal(ctx.doPost(ev).content, 'ok');
    assert.equal(visibleRows(store, 'Chi').length, 1);
  });

  it('a lock it cannot get still throws (Google answers an error page, the caller retries)', () => {
    const { ctx, mocks, store } = make();
    mocks.LockService._forceHold(true);
    assert.throws(() => ctx.doPost(postEvent(SECRET, telegramUpdate(701, 'cafe 30k'))), /lock/i);
    mocks.LockService._forceHold(false);
    assert.equal(visibleRows(store, 'Chi').length, 0);
  });
});

describe('doPost batch (test proxy)', () => {
  it('handles updates in order: /undo removes the entry sent just before it', () => {
    const { ctx, mocks, store } = make();
    mocks.fetches.length = 0;
    const out = ctx.doPost(postEvent(SECRET, batch([
      telegramUpdate(710, 'bánh mì 20k'), telegramUpdate(711, 'kẹo 10k'), telegramUpdate(712, '/undo')
    ])));
    assert.equal(out.content, 'batch:ok,ok,ok');
    const rows = notes(store);
    assert.equal(rows.length, 1);
    assert.match(rows[0], /bánh mì/);
    const sent = texts(mocks);
    assert.equal(sent.length, 3, 'one reply per update');
    assert.match(sent[0], /20\.000/);
    assert.match(sent[1], /10\.000/);
    assert.equal(mocks.LockService._isHeld(), false);
  });

  it('a resent batch is deduped per update_id', () => {
    const { ctx, store } = make();
    const ev = postEvent(SECRET, batch([telegramUpdate(720, 'cafe 30k'), telegramUpdate(721, 'grab 40k')]));
    assert.equal(ctx.doPost(ev).content, 'batch:ok,ok');
    assert.equal(ctx.doPost(ev).content, 'batch:ok,ok');
    assert.equal(visibleRows(store, 'Chi').length, 2);
  });

  it('sheet error stops the batch: first answers retry, the rest skip, nothing written', () => {
    const { ctx, mocks, store } = make();
    breakSheetOpen(ctx, 1);
    const ev = postEvent(SECRET, batch([telegramUpdate(730, 'phở 45k'), telegramUpdate(731, 'kẹo 10k'), telegramUpdate(732, '/undo')]));
    assert.equal(ctx.doPost(ev).content, 'batch:retry,skip,skip');
    assert.equal(visibleRows(store, 'Chi').length, 0);
    assert.equal(mocks.LockService._isHeld(), false);
    assert.equal(ctx.doPost(ev).content, 'batch:ok,ok,ok');
    const rows = notes(store);
    assert.equal(rows.length, 1);
    assert.match(rows[0], /phở/);
  });

  it('partly done batch: done updates answer ok again, the rest are handled once', () => {
    const { ctx, store } = make();
    assert.equal(ctx.doPost(postEvent(SECRET, telegramUpdate(740, 'cafe 30k'))).content, 'ok');
    const out = ctx.doPost(postEvent(SECRET, batch([telegramUpdate(740, 'cafe 30k'), telegramUpdate(741, 'grab 40k')])));
    assert.equal(out.content, 'batch:ok,ok');
    assert.equal(visibleRows(store, 'Chi').length, 2);
  });

  it('takes at most 5 updates per call', () => {
    const { ctx, store } = make();
    const ups = [0, 1, 2, 3, 4, 5].map((i) => telegramUpdate(750 + i, 'cafe ' + (10 + i) + 'k'));
    assert.equal(ctx.doPost(postEvent(SECRET, batch(ups))).content, 'batch:ok,ok,ok,ok,ok');
    assert.equal(visibleRows(store, 'Chi').length, 5);
  });

  it('missing token answers no_token for every update', () => {
    const { ctx, mocks } = make();
    delete mocks.properties.TELEGRAM_TOKEN;
    delete mocks.properties.TELEGRAM_BOT_TOKEN;
    assert.equal(ctx.doPost(postEvent(SECRET, batch([telegramUpdate(760, 'a 1k'), telegramUpdate(761, 'b 1k')]))).content, 'batch:no_token,no_token');
  });

  it('wrong secret is refused before anything is read', () => {
    const { ctx, store } = make();
    assert.equal(ctx.doPost(postEvent('nope', batch([telegramUpdate(770, 'cafe 30k')]))).content, 'unauthorized');
    assert.equal(visibleRows(store, 'Chi').length, 0);
  });
});

describe('send: plain-text resend only for HTML problems', () => {
  const run = (reply) => {
    const env = make({ fetchHandler: (rec) => (/sendMessage/.test(rec.url) ? JSON.stringify(reply) : null) });
    env.mocks.fetches.length = 0;
    env.ctx.doPost(postEvent(SECRET, telegramUpdate(780, 'ăn sáng 30k')));
    return texts(env.mocks).length;
  };
  it('chat not found: one call, no resend', () => {
    assert.equal(run({ ok: false, error_code: 400, description: 'Bad Request: chat not found' }), 1);
  });
  it('bot blocked: one call, no resend', () => {
    assert.equal(run({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }), 1);
  });
  it("HTML parse error: resent as plain text", () => {
    assert.equal(run({ ok: false, error_code: 400, description: "Bad Request: can't parse entities: unsupported start tag" }), 2);
  });
  it('server error: resent once', () => {
    assert.equal(run({ ok: false, error_code: 502, description: 'Bad Gateway' }), 2);
  });
});
