'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, postEvent } = require('./helpers');

const A = 900000301; // records the entry
const B = 900000302; // the other member
const SECRET = 'test-webhook-secret';

function setup(opts) {
  opts = opts || {};
  const env = make({
    owner: false,
    fetchHandler(rec) {
      if (/\/sendMessage$/.test(rec.url) && opts.failFor && JSON.parse(rec.options.payload).chat_id === opts.failFor) {
        return { ok: false, error_code: opts.code || 400, description: opts.desc || 'Bad Request: chat not found' };
      }
      return { ok: true, result: {} };
    }
  });
  say(env.app, '/start', A, 'Lan');
  if (!opts.solo) {
    const code = say(env.app, '/themthanhvien', A, 'Lan').match(/<code>([A-Z0-9]{8})<\/code>/)[1];
    say(env.app, '/join ' + code, B, 'An');
  }
  env.mocks.fetches.length = 0;
  return env;
}

function upd(id, uid, text) {
  const from = { id: uid, first_name: uid === A ? 'Lan' : 'An' };
  return { update_id: id, message: { message_id: id, chat: { id: uid, type: 'private' }, from, text } };
}

const post = (env, u) => env.ctx.doPost(postEvent(SECRET, u));
const sends = (env) => env.mocks.fetches.filter((f) => /\/sendMessage$/.test(f.url)).map((f) => JSON.parse(f.options.payload));
const to = (env, uid) => sends(env).filter((p) => p.chat_id === uid);
const store = (env) => new env.ctx.Finbot.Store(env.mocks.ss);
const log = (env) => store(env)._readAll_(env.ctx.Finbot.HIDDEN.notifyLog);
const txs = (env) => store(env).listTx({});

describe('household notifications', () => {
  it('tells the other member, not the author', () => {
    const env = setup();
    post(env, upd(5001, A, 'phở 50k'));
    const toB = to(env, B);
    assert.equal(toB.length, 1);
    assert.equal(toB[0].text, '🔔 <b>Lan</b> vừa ghi chi phở 50.000đ, Ăn uống');
    assert.equal(to(env, A).length, 1, 'author gets only the normal reply');
    assert.ok(!/🔔/.test(to(env, A)[0].text));
    const rows = log(env);
    assert.equal(rows.length, 1);
    assert.equal(String(rows[0].update_id), '5001');
    assert.equal(Number(rows[0].author_id), A);
    assert.equal(Number(rows[0].recipient_id), B);
    assert.equal(Number(rows[0].ok), 1);
  });

  it('works both ways and for income', () => {
    const env = setup();
    post(env, upd(5002, B, 'lương 20 triệu'));
    const toA = to(env, A);
    assert.equal(toA.length, 1);
    assert.match(toA[0].text, /^🔔 <b>An<\/b> vừa ghi thu lương 20\.000\.000đ, /);
  });

  it('sends one message for several entries in one update', () => {
    const env = setup();
    post(env, upd(5003, A, 'phở 50k, cafe 30k'));
    const toB = to(env, B);
    assert.equal(toB.length, 1);
    assert.match(toB[0].text, /vừa ghi 2 khoản:\n• chi phở 50\.000đ, Ăn uống\n• chi cafe 30\.000đ, /);
    assert.equal(log(env).length, 1);
  });

  it('/undo tells the other member', () => {
    const env = setup();
    post(env, upd(5004, A, 'phở 50k'));
    env.mocks.fetches.length = 0;
    post(env, upd(5005, A, '/undo'));
    assert.equal(txs(env).length, 0);
    const toB = to(env, B);
    assert.equal(toB.length, 1);
    assert.equal(toB[0].text, '🔔 <b>Lan</b> vừa xoá khoản chi phở 50.000đ, Ăn uống');
  });

  it('/undo with nothing to delete sends no notice', () => {
    const env = setup();
    post(env, upd(5006, A, '/undo'));
    assert.equal(to(env, B).length, 0);
    assert.equal(log(env).length, 0);
  });

  it('a resent update (Telegram retry or proxy cron) never notifies twice', () => {
    const env = setup();
    post(env, upd(5007, A, 'phở 50k'));
    post(env, upd(5007, A, 'phở 50k'));
    env.ctx.CacheService.getScriptCache().remove && env.ctx.CacheService.getScriptCache().remove('upd:5007');
    post(env, upd(5007, A, 'phở 50k'));
    assert.equal(to(env, B).length, 1);
    assert.equal(log(env).length, 1);
    assert.equal(txs(env).length, 1);
  });

  it('records the entry and logs the error when the other member cannot be reached', () => {
    const env = setup({ failFor: B });
    const out = post(env, upd(5008, A, 'phở 50k'));
    assert.equal(txs(env).length, 1);
    assert.match(to(env, A)[0].text, /Đã ghi/);
    assert.equal(to(env, B).length, 1, 'tried once, no retry storm');
    const rows = log(env);
    assert.equal(rows.length, 1);
    assert.equal(Number(rows[0].ok), 0);
    assert.equal(Number(rows[0].error_code), 400);
    assert.match(String(rows[0].error), /chat not found/);
    assert.ok(out);
    // the update is still marked handled, so a resend does not record or notify again
    post(env, upd(5008, A, 'phở 50k'));
    assert.equal(txs(env).length, 1);
    assert.equal(log(env).length, 1);
  });

  it('a member who blocked the bot (403) is only logged', () => {
    const env = setup({ failFor: B, code: 403, desc: 'Forbidden: bot was blocked by the user' });
    post(env, upd(5009, A, 'phở 50k'));
    assert.equal(txs(env).length, 1);
    assert.equal(Number(log(env)[0].error_code), 403);
  });

  it('a household with one member sends no notice', () => {
    const env = setup({ solo: true });
    post(env, upd(5010, A, 'phở 50k'));
    assert.equal(sends(env).length, 1);
    assert.equal(log(env).length, 0);
  });

  it('non-entry messages send no notice', () => {
    const env = setup();
    post(env, upd(5011, A, '/help'));
    post(env, upd(5012, A, '/thang'));
    assert.equal(to(env, B).length, 0);
    assert.equal(log(env).length, 0);
  });

  it('business entries (/von, /ban) and their /undo are announced too', () => {
    const env = setup();
    post(env, upd(5020, A, '/von 3tr4 Huawei watch fit 5 pro'));
    const n1 = to(env, B);
    assert.equal(n1.length, 1);
    assert.match(n1[0].text, /^🔔 <b>Lan<\/b> vừa ghi chi phí KD .*Huawei watch fit 5 pro.* 3\.400\.000đ/);
    assert.ok(!/undefined|null/.test(n1[0].text));
    env.mocks.fetches.length = 0;
    post(env, upd(5021, A, '/ban 3tr7 Huawei watch fit 5 pro'));
    const n2 = to(env, B);
    assert.equal(n2.length, 1);
    assert.match(n2[0].text, /vừa ghi doanh thu .* 3\.700\.000đ/);
    assert.ok(!/undefined|null/.test(n2[0].text));
    env.mocks.fetches.length = 0;
    post(env, upd(5022, A, '/undo'));
    assert.match(to(env, B)[0].text, /vừa xoá khoản doanh thu .* 3\.700\.000đ/);
    assert.equal(log(env).length, 3);
    assert.equal(to(env, A).filter((p) => /^🔔/.test(p.text)).length, 0);
  });

  it('escapes HTML in the note', () => {
    const env = setup();
    post(env, upd(5013, A, 'bánh <b>x</b> 20k'));
    const t = to(env, B)[0].text;
    assert.ok(!/<b>x<\/b>/.test(t));
    assert.match(t, /&lt;b&gt;x&lt;\/b&gt;/);
  });
});
