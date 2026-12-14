'use strict';

// A network error from UrlFetchApp quotes the request URL, which carries the bot token.
// That text must never reach the Apps Script log or the _notify tab.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, addWife, OWNER, WIFE, postEvent, telegramUpdate } = require('./helpers');

// Made-up value. It is joined at run time so that no literal in the repo looks
// like a real bot token to secret scanners; the redaction still sees the real shape.
const TOKEN = ['123456789', 'AAFake' + 'TokenForTestsOnly_abcdefghijk'].join(':');

describe('bot token never leaks through error messages', () => {
  it('redactToken removes the token and any bot URL', () => {
    const { ctx } = make();
    const r = ctx.Finbot.Webhook.redactToken;
    assert.equal(r('Address unavailable: https://api.telegram.org/bot' + TOKEN + '/sendMessage', TOKEN),
      'Address unavailable: https://api.telegram.org/bot<token>/sendMessage');
    assert.equal(r('x https://api.telegram.org/bot42:Other_Token-1/getMe', ''), 'x https://api.telegram.org/bot<token>/getMe');
  });

  it('a failing send to the other member is logged and recorded without the token', () => {
    let failSends = false;
    const env = make({
      properties: { TELEGRAM_TOKEN: TOKEN },
      fetchHandler(rec) {
        if (failSends && /\/sendMessage$/.test(rec.url) && (failSends === 'all' || JSON.parse(rec.options.payload).chat_id === WIFE)) {
          throw new Error('Address unavailable: ' + rec.url);
        }
        return { ok: true, result: {} };
      }
    });
    addWife(env.app);
    failSends = true;
    env.ctx.doPost(postEvent('test-webhook-secret', telegramUpdate(880001, 'phở 50k')));
    // The reply to the owner goes out; the notice to the other member fails and is recorded.
    failSends = 'all';
    env.ctx.doPost(postEvent('test-webhook-secret', telegramUpdate(880002, 'cà phê 30k')));
    const logs = env.mocks.Logger._logs.join('\n');
    assert.equal(logs.indexOf(TOKEN), -1);
    assert.equal(logs.indexOf(TOKEN.split(':')[1].slice(0, 10)), -1);
    const store = new env.ctx.Finbot.Store(env.mocks.ss);
    const rows = store._readAll_(env.ctx.Finbot.HIDDEN.notifyLog);
    assert.ok(rows.length >= 1);
    assert.ok(rows.some((row) => Number(row.ok) === 0 && /Address unavailable/.test(String(row.error))));
    assert.ok(logs.length > 0, 'the failed reply should be logged');
    for (const row of rows) {
      assert.equal(String(row.error).indexOf(TOKEN.split(':')[0]), -1, 'no part of the token in _notify');
    }
    assert.ok(say(env.app, '/today', OWNER).length > 0, 'the bot keeps working');
  });
});
