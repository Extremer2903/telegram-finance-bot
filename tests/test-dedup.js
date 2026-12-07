'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, telegramUpdate, postEvent, OWNER, visibleRows } = require('./helpers');

describe('webhook dedup and lock', () => {
  it('duplicate update_id is processed once', () => {
    const { app, mocks, ctx, store } = make();
    const ev = postEvent('test-webhook-secret', telegramUpdate(42, 'ăn trưa 160k'));
    const first = ctx.doPost(ev);
    assert.equal(first.content, 'ok');
    const chi1 = visibleRows(store, 'Chi');
    assert.equal(chi1.length, 1);
    assert.equal(chi1[0][4], 160000);
    const sends1 = mocks.fetches.filter((f) => /sendMessage/.test(f.url)).length;
    assert.ok(sends1 >= 1);
    const second = ctx.doPost(ev);
    assert.equal(second.content, 'ok');
    assert.equal(visibleRows(store, 'Chi').length, 1);
    const sends2 = mocks.fetches.filter((f) => /sendMessage/.test(f.url)).length;
    assert.equal(sends2, sends1);
  });

  it('cache hit without rereading the sheet still dedups', () => {
    const { ctx, store, mocks } = make();
    const ev = postEvent('test-webhook-secret', telegramUpdate(99, 'cafe 35k'));
    ctx.doPost(ev);
    // Simulate a second instance that still has cache but we also persist _seen
    assert.equal(store.hasSeen(99), true);
    ctx.doPost(postEvent('test-webhook-secret', telegramUpdate(99, 'cafe 35k')));
    assert.equal(visibleRows(store, 'Chi').length, 1);
  });

  it('rejects missing or wrong webhook secret', () => {
    const { ctx, store } = make();
    const bad = ctx.doPost(postEvent('wrong', telegramUpdate(1, 'ăn 10k')));
    assert.equal(bad.content, 'unauthorized');
    assert.equal(visibleRows(store, 'Chi').length, 0);
    const noSec = ctx.doPost({ parameter: {}, postData: { contents: JSON.stringify(telegramUpdate(2, 'ăn 10k')) } });
    assert.equal(noSec.content, 'unauthorized');
  });

  it('two different updates both succeed with distinct keys', () => {
    const { ctx, store } = make();
    ctx.doPost(postEvent('test-webhook-secret', telegramUpdate(10, 'ăn trưa 50k')));
    ctx.doPost(postEvent('test-webhook-secret', telegramUpdate(11, 'cafe 35k')));
    const chi = visibleRows(store, 'Chi');
    assert.equal(chi.length, 2);
    assert.deepEqual(chi.map((r) => r[0]).sort(), ['SH-1000', 'SH-1001']);
    assert.ok(store.hasSeen(10) && store.hasSeen(11));
  });

  it('lock failure is thrown so Telegram can retry (not silently acked)', () => {
    const { ctx, mocks } = make();
    mocks.LockService._forceHold(true);
    assert.throws(() => ctx.doPost(postEvent('test-webhook-secret', telegramUpdate(7, 'ăn 10k'))));
    mocks.LockService._forceHold(false);
  });

  it('lock is released after a successful doPost', () => {
    const { ctx, mocks } = make();
    ctx.doPost(postEvent('test-webhook-secret', telegramUpdate(8, 'ăn 10k')));
    assert.equal(mocks.LockService._isHeld(), false);
  });

  it('tickReminders sends due reminders once', () => {
    const { app, clock, mocks, ctx } = make();
    clock.set(2026, 11, 5, 9, 0, 0);
    // Created after 8:00 so skipped today; move to next month
    say(app, '/nhac 5 tiền nhà 5tr');
    clock.set(2026, 12, 5, 8, 5, 0);
    ctx.Finbot._clock = clock;
    ctx.tickReminders();
    const sends = mocks.fetches.filter((f) => /sendMessage/.test(f.url));
    assert.ok(sends.length >= 1, 'expected a reminder send');
    const before = sends.length;
    ctx.tickReminders();
    assert.equal(mocks.fetches.filter((f) => /sendMessage/.test(f.url)).length, before);
  });
});

describe('webhook allowed list', () => {
  it('ALLOWED blocks unknown users when set', () => {
    const { ctx, store } = make({ properties: { ALLOWED: String(OWNER) } });
    ctx.doPost(postEvent('test-webhook-secret', telegramUpdate(20, 'ăn 10k', {
      id: 5555, first_name: 'Lạ'
    })));
    assert.equal(visibleRows(store, 'Chi').length, 0);
  });
});

describe('goLive and webhook secret', () => {
  it('generates WEBHOOK_SECRET when missing and does not log it', () => {
    const { ctx, mocks } = make({ properties: { TELEGRAM_TOKEN: 'test-token-not-real', BOT_USERNAME: 'ExampleFinanceBot' } });
    // no WEBHOOK_SECRET in properties
    delete mocks.properties.WEBHOOK_SECRET;
    const res = ctx.goLive('https://script.google.com/macros/s/fake-deployment/exec');
    assert.ok(mocks.properties.WEBHOOK_SECRET);
    assert.ok(mocks.properties.WEBHOOK_SECRET.length >= 32);
    const calls = mocks.fetches.filter((f) => /setWebhook/.test(f.url));
    assert.equal(calls.length, 1);
    const payload = JSON.parse(calls[0].options.payload);
    assert.match(payload.url, /[?&]k=/);
    assert.ok(payload.url.indexOf(mocks.properties.WEBHOOK_SECRET) >= 0);
    const logs = (mocks.Logger._logs || []).join('\n');
    assert.equal(logs.indexOf(mocks.properties.WEBHOOK_SECRET), -1);
    assert.ok(res && res.ok);
  });
});
