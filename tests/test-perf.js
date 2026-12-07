'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, telegramUpdate, postEvent, visibleRows } = require('./helpers');
const { serviceTotal } = require('./mock-gas');

describe('webhook call budget', () => {
  it('a normal expense does not re-seed or re-ensure, and a retry does not touch Sheets', () => {
    const { ctx, mocks, store } = make();
    // make() already ensured + seeded; production later requests should be cheap.
    mocks.resetStats();
    const ev = postEvent('test-webhook-secret', telegramUpdate(501, 'cafe 30k'));
    const first = ctx.doPost(ev);
    assert.equal(first.content, 'ok');
    assert.equal(visibleRows(store, 'Chi').length, 1);
    const firstCalls = serviceTotal(mocks.stats);
    assert.ok(firstCalls <= 80, 'first message service calls should be <= 80, got ' + firstCalls +
      ' getValues=' + mocks.stats.getValues + ' getSheetByName=' + mocks.stats.getSheetByName);
    assert.ok(mocks.stats.getValues <= 25, 'getValues should be <= 25, got ' + mocks.stats.getValues);
    assert.equal(mocks.stats.insertSheet, 0);
    const sends1 = mocks.fetches.filter((f) => /sendMessage/.test(f.url)).length;
    assert.ok(sends1 >= 1);

    mocks.resetStats();
    const second = ctx.doPost(ev);
    assert.equal(second.content, 'ok');
    assert.equal(mocks.stats.getValues, 0);
    assert.equal(mocks.stats.openById, 0);
    assert.equal(mocks.stats.getActive, 0);
    assert.equal(mocks.stats.getSheetByName, 0);
    assert.equal(mocks.stats.setValues, 0);
    assert.equal(mocks.stats.fetch, 0);
    assert.equal(serviceTotal(mocks.stats), 0);
    assert.equal(visibleRows(store, 'Chi').length, 1);
  });

  it('does not scan visible Chi/Thu ledgers when sheet_seq is already at the floor', () => {
    const { ctx, mocks, store } = make();
    store.setKv('sheet_seq:SH', 1000);
    ctx.Finbot._ledgerScanCount = 0;
    mocks.resetStats();
    const ev = postEvent('test-webhook-secret', telegramUpdate(601, 'cafe 30k'));
    const res = ctx.doPost(ev);
    assert.equal(res.content, 'ok');
    assert.equal(ctx.Finbot._ledgerScanCount || 0, 0);
    assert.equal(visibleRows(store, 'Chi')[0][0], 'SH-1001');
    const perf = store._readAll_(ctx.Finbot.HIDDEN.perf);
    assert.ok(perf.length >= 1, 'expected a _perf row');
    assert.equal(String(perf[perf.length - 1].update_id), '601');
    assert.ok(Number(perf[perf.length - 1].total_ms) >= 0);
  });
});
