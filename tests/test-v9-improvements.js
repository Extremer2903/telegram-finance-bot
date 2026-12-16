'use strict';

// Regression & acceptance tests for v9 improvements (Packages 1, 2, 3).
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, addWife, OWNER, WIFE, STRANGER, postEvent, visibleRows } = require('./helpers');

const SECRET = 'test-webhook-secret';
const post = (env, upd) => env.ctx.doPost(postEvent(SECRET, upd));
const sends = (env) => env.mocks.fetches
  .filter((f) => /\/sendMessage$/.test(f.url))
  .map((f) => JSON.parse(f.options.payload));
const edits = (env) => env.mocks.fetches
  .filter((f) => /\/editMessage(Text|ReplyMarkup)$/.test(f.url))
  .map((f) => ({ method: f.url.split('/').pop(), payload: JSON.parse(f.options.payload) }));
const txs = (env, f) => new env.ctx.Finbot.Store(env.mocks.ss).listTx(f || {});

function msgUpd(id, uid, text, name) {
  return {
    update_id: id,
    message: { message_id: id, chat: { id: uid, type: 'private' }, from: { id: uid, first_name: name || 'Owner' }, text }
  };
}
function cbUpd(id, uid, data, name) {
  return {
    update_id: id,
    callback_query: {
      id: 'cb' + id,
      from: { id: uid, first_name: name || 'Owner' },
      data,
      message: { message_id: 99, chat: { id: uid, type: 'private' } }
    }
  };
}

describe('Package 1: parsing fixes (income, FX sell, Vietnamese word amounts, dates, /von & /ban dates)', () => {
  it('income keywords synced: bán đồ, được trả, trả lại, bán ngoại tệ -> thu_khac', () => {
    const { ctx } = make({ owner: false });
    const P = ctx.Finbot.Parsing;
    for (const [text, amt] of [
      ['bán đồ 500k', 500000],
      ['bạn trả lại 200k', 200000],
      ['được trả 1tr', 1000000],
      ['bán 500 usd được 12tr5', 12500000],
      ['bán 200 đô nhận 5tr', 5000000]
    ]) {
      const e = P.parseEntry(text);
      assert.ok(e, text);
      assert.equal(e.income, true, text + ' must be income');
      assert.equal(e.amount, amt, text);
      assert.equal(e.category, 'thu_khac', text);
    }
    // Expenses with "trả" must stay expense
    assert.equal(P.parseEntry('trả nợ 5tr').income, false);
    assert.equal(P.parseEntry('trả tiền thực phẩm 3tr').income, false);
  });

  it('selling foreign currency without VND amount asks for actual VND received (foreign_sell)', () => {
    const { app, store } = make();
    const out = say(app, 'bán 500 usd');
    assert.match(out, /bán ngoại tệ/i);
    assert.match(out, /VND/i);
    assert.equal(visibleRows(store, 'Chi').length, 0);
    assert.equal(visibleRows(store, 'Thu').length, 0);
  });

  it('word amounts: nửa triệu, nửa củ, 15 củ, mười lăm củ, trăm hai, trăm rưỡi parsed locally without Gemini', () => {
    const { ctx } = make({ owner: false });
    const P = ctx.Finbot.Parsing;
    const today = new ctx.Finbot.TzDate(2026, 11, 21);
    const cases = [
      ['ăn lẩu nửa triệu', 500000],
      ['mua áo nửa củ', 500000],
      ['nhận lương mười lăm củ', 15000000],
      ['cọc 1 củ rưỡi', 1500000],
      ['xăng xe trăm hai', 120000],
      ['cafe trăm rưỡi', 150000]
    ];
    for (const [text, expected] of cases) {
      const r = P.parseMessage(text, today);
      assert.ok(r && r.entries.length === 1, text);
      assert.equal(r.entries[0].amount, expected, text);
    }
    // "tram xang 200k" must NOT misread "tram" as 100
    assert.equal(P.parseMessage('tram xang 200k', today).entries[0].amount, 200000);
  });

  it('relative yesterday phrases (tối qua, sáng qua, đêm qua) & future-date rejection', () => {
    const { app, clock, store } = make();
    clock.set(2026, 11, 21, 12, 0, 0);
    say(app, 'tối qua ăn lẩu 500k');
    say(app, 'sáng qua phở 50k');
    const all = store.listTx({});
    assert.equal(all.length, 2);
    assert.equal(all[0].day, '2026-11-20');
    assert.equal(all[1].day, '2026-11-20');

    for (const bad of ['phở 50k ngày mai', 'cafe 30k 25/11', 'ăn 50k 01/12/2027']) {
      const out = say(app, bad);
      assert.match(out, /tương lai/i, bad);
    }
    assert.equal(store.listTx({}).length, 2);
  });

  it('/von and /ban support past dates, word amounts, and reject future dates', () => {
    const { app, clock, store } = make();
    clock.set(2026, 11, 21, 12, 0, 0);
    const v = say(app, '/von 3tr4 Huawei watch hôm qua');
    assert.match(v, /20\/11\/2026/);
    assert.doesNotMatch(v, /hôm qua/);
    const b = say(app, '/ban bốn triệu Huawei watch 20/11');
    assert.match(b, /4\.000\.000đ/);
    assert.match(b, /20\/11\/2026/);
    assert.match(say(app, '/von 1tr keycap ngày mai'), /tương lai/i);
    const biz = store.listTx({ kinds: ['biz_cost', 'biz_rev'] });
    assert.equal(biz.length, 2);
    assert.equal(biz[0].day, '2026-11-20');
    assert.equal(biz[1].day, '2026-11-20');
  });

  it('Gemini photo prompt allows income transfers and falls back to GEMINI_FALLBACK_MODEL on 503', () => {
    const modelsCalled = [];
    let promptSeen = '';
    const env = make({
      properties: { GEMINI_API_KEY: 'fake-key', GEMINI_FALLBACK_MODEL: 'gemini-2.5-flash' },
      fetchHandler(rec) {
        if (/generativelanguage/.test(rec.url)) {
          modelsCalled.push(rec.url);
          promptSeen = JSON.parse(rec.options.payload).systemInstruction.parts[0].text;
          if (modelsCalled.length === 1) return { _status: 503, _body: 'unavailable' };
          return {
            candidates: [{
              content: {
                role: 'model',
                parts: [{ text: JSON.stringify({ amount: 5000000, type: 'thu', category: 'luong', note: 'chuyển khoản lương', date: '2026-11-15', merchant: 'VCB' }) }]
              }
            }]
          };
        }
        return { ok: true, result: {} };
      }
    });
    const r = env.ctx.Finbot.Gemini.fromImage('AAAA', 'image/jpeg', '', env.clock().date());
    assert.equal(r.ok, true);
    assert.equal(r.draft.kind, 'income');
    assert.equal(modelsCalled.length, 2);
    assert.match(modelsCalled[1], /gemini-2\.5-flash/);
    assert.match(promptSeen, /type = thu/);
  });

  it('budget alert fires strongly ONCE per 80%/100% milestone and notifies household partner', () => {
    const env = make();
    addWife(env.app);
    say(env.app, '/budget 10tr');
    env.mocks.fetches.length = 0;

    // Crosses 80%: strong warning + alert to wife
    post(env, msgUpd(9001, OWNER, 'mua túi 8tr5'));
    const toOwner1 = sends(env).filter((m) => m.chat_id === OWNER).pop().text;
    const toWife1 = sends(env).filter((m) => m.chat_id === WIFE).pop().text;
    assert.match(toOwner1, /Vừa chạm mốc 80%/);
    assert.match(toWife1, /Vừa chạm mốc 80%/);

    // Subsequent small spend still in 80-99%: compact 1-line summary, NO repeated strong warning
    env.mocks.fetches.length = 0;
    post(env, msgUpd(9002, OWNER, 'cafe 100k'));
    const toOwner2 = sends(env).filter((m) => m.chat_id === OWNER).pop().text;
    const toWife2 = sends(env).filter((m) => m.chat_id === WIFE).pop().text;
    assert.doesNotMatch(toOwner2, /Vừa chạm mốc 80%|chi tiêu chậm lại/);
    assert.match(toOwner2, /86%/);
    assert.doesNotMatch(toWife2, /80%/);

    // Crosses 100%: strong 100% alert once
    env.mocks.fetches.length = 0;
    post(env, msgUpd(9003, OWNER, 'mua đồ 2tr'));
    const toOwner3 = sends(env).filter((m) => m.chat_id === OWNER).pop().text;
    const toWife3 = sends(env).filter((m) => m.chat_id === WIFE).pop().text;
    assert.match(toOwner3, /Đã VƯỢT ngân sách tháng/);
    assert.match(toWife3, /Đã VƯỢT ngân sách tháng/);

    // Subsequent spend >100%: compact 1-line summary
    env.mocks.fetches.length = 0;
    post(env, msgUpd(9004, OWNER, 'nước mía 20k'));
    const toOwner4 = sends(env).filter((m) => m.chat_id === OWNER).pop().text;
    assert.doesNotMatch(toOwner4, /Cân nhắc dừng/);
    assert.match(toOwner4, /vượt/);
  });
});

describe('Package 2: inline buttons, /undo 24h guard, /month, /tim, /ton aging, /mon, anomaly & weekly summary', () => {
  it('inline buttons change category and undo exact entry, with permission check', () => {
    const env = make();
    addWife(env.app);
    env.mocks.fetches.length = 0;
    post(env, msgUpd(9101, OWNER, 'mua linh tinh 100k'));
    const sent = sends(env).find((m) => m.chat_id === OWNER);
    const btns = sent.reply_markup.inline_keyboard[0].map((b) => b.callback_data);
    assert.equal(btns[0], 't:c:1');
    assert.equal(btns[1], 't:u:1');

    // Member cannot edit/delete owner's entry
    post(env, cbUpd(9102, WIFE, 't:u:1', 'Vợ'));
    assert.equal(txs(env).length, 1);

    // Owner changes category via inline button to an_uong
    post(env, cbUpd(9103, OWNER, 't:c:1'));
    assert.ok(edits(env).some((e) => e.method === 'editMessageReplyMarkup'));
    post(env, cbUpd(9104, OWNER, 't:s:1:an_uong'));
    assert.equal(txs(env)[0].category, 'an_uong');
    assert.equal(String(visibleRows(env.store, 'Chi')[0][5]).toLowerCase(), 'ăn uống');

    // Owner undoes via inline button
    post(env, cbUpd(9105, OWNER, 't:u:1'));
    assert.equal(txs(env).length, 0);
    assert.equal(visibleRows(env.store, 'Chi').length, 0);
  });

  it('/undo older than 24h asks for confirmation; /undo ok deletes it', () => {
    const { app, clock, store } = make();
    clock.set(2026, 11, 10, 12, 0, 0);
    say(app, 'phở 50k');
    clock.set(2026, 11, 13, 12, 0, 0);
    const ask = say(app, '/undo');
    assert.match(ask, /Xác nhận xoá/);
    assert.equal(store.listTx({}).length, 1);
    const ok = say(app, '/undo ok');
    assert.match(ok, /Đã xóa/);
    assert.equal(store.listTx({}).length, 0);
  });

  it('Gemini draft quick-edit flips Thu/Chi and updates category inline', () => {
    const env = make({
      properties: { GEMINI_API_KEY: 'fake-key' },
      fetchHandler(rec) {
        if (/generativelanguage/.test(rec.url)) {
          return {
            candidates: [{
              content: {
                role: 'model',
                parts: [{ text: JSON.stringify({ amount: 250000, type: 'chi', category: 'khac', note: 'chuyển khoản bạn', date: '2026-11-15', merchant: null }) }]
              }
            }]
          };
        }
        return { ok: true, result: {} };
      }
    });
    env.mocks.fetches.length = 0;
    post(env, msgUpd(9201, OWNER, 'bạn chuyển khoản hôm nay'));
    post(env, cbUpd(9202, OWNER, 'd:m:9201'));
    post(env, cbUpd(9203, OWNER, 'd:t:9201'));
    post(env, cbUpd(9204, OWNER, 'd:k:9201:thuong'));
    post(env, cbUpd(9205, OWNER, 'd:s:9201'));
    const list = txs(env);
    assert.equal(list.length, 1);
    assert.equal(list[0].kind, 'income');
    assert.equal(list[0].category, 'thuong');
  });

  it('/month [arg], /kdthang [arg], /recent [N], and /tim', () => {
    const { app, clock } = make();
    clock.set(2026, 10, 15, 12, 0, 0);
    say(app, 'grab 40k');
    say(app, '/von 2tr GMK keycap');
    say(app, '/ban 3tr GMK keycap');
    clock.set(2026, 11, 20, 12, 0, 0);
    say(app, 'grab 60k');
    say(app, 'cafe 30k');
    say(app, 'phở 50k');

    assert.match(say(app, '/month 10'), /Tháng 10\/2026[\s\S]*40\.000đ/);
    assert.match(say(app, '/month truoc'), /Tháng 10\/2026[\s\S]*40\.000đ/);
    assert.match(say(app, '/kdthang 10/2026'), /Kinh doanh tháng 10\/2026[\s\S]*1\.000\.000đ/);
    assert.match(say(app, '/recent 2'), /2 khoản gần nhất/);
    const tMonth = say(app, '/tim grab');
    assert.match(tMonth, /1 khoản/);
    assert.match(tMonth, /60\.000đ/);
    const tAll = say(app, '/tim all grab');
    assert.match(tAll, /2 khoản/);
    assert.match(tAll, /100\.000đ/);
  });

  it('/ton shows inventory aging + stale flag >= 60 days, and /mon shows item detail', () => {
    const { app, clock } = make();
    clock.set(2026, 9, 1, 10, 0, 0);
    say(app, '/von 4tr bộ artisan 2 món');
    say(app, '/von 100k ship M1000');
    clock.set(2026, 11, 15, 10, 0, 0); // 75 days later
    say(app, '/ban 2tr5 1 món M1000');
    const ton = say(app, '/ton');
    assert.match(ton, /tồn 75 ngày ⏳/);
    const mon = say(app, '/mon M1000');
    assert.match(mon, /M1000/);
    assert.match(mon, /4\.100\.000đ/);
    assert.match(mon, /Lãi thực/);
    assert.match(mon, /Lịch sử giao dịch/);
  });

  it('anomaly alert flags expense >= 3x 90-day category average (>= 500k)', () => {
    const { app } = make();
    say(app, 'phở 50k');
    say(app, 'bún 50k');
    say(app, 'cơm 50k');
    const spike = say(app, 'ăn lẩu 600k');
    assert.match(spike, /cao gấp 12 lần mức trung bình/);
  });

  it('weekly summary runs on Sunday >= 20:00 once per week for all members, and via /tongket', () => {
    const { app, clock } = make();
    addWife(app);
    clock.set(2026, 11, 15, 19, 0, 0); // 2026-11-15 is Sunday
    say(app, 'ăn trưa 200k');
    assert.equal(app.dueWeeklySummary().length, 0);
    clock.set(2026, 11, 15, 20, 5, 0);
    const due = app.dueWeeklySummary();
    assert.equal(due.length, 2);
    assert.match(due[0][1], /Tóm tắt tuần/);
    assert.equal(app.dueWeeklySummary().length, 0, 'sent only once per Sunday');
    assert.match(say(app, '/tongket'), /Tóm tắt tuần/);
  });
});

describe('Package 3: Vietnamese aliases, clean HELP_TEXT, and single-write log pruning', () => {
  it('Vietnamese aliases map to English commands', () => {
    const { app } = make();
    say(app, 'ăn sáng 40k');
    assert.match(say(app, '/homnay'), /40\.000đ/);
    assert.match(say(app, '/tuan'), /7 ngày qua/);
    assert.match(say(app, '/thang'), /Tháng 11\/2026/);
    assert.match(say(app, '/gannhat'), /1 khoản gần nhất/);
    assert.match(say(app, '/ngansach 5tr'), /5\.000\.000đ/);
    assert.match(say(app, '/goiy'), /Lời khuyên/);
    assert.match(say(app, '/huongdan'), /HƯỚNG DẪN ĐẦY ĐỦ/);
    assert.match(say(app, '/hoantac'), /Đã xóa/);
  });

  it('HELP_TEXT escapes all & and avoids mixed "Bot" wording', () => {
    const { app } = make();
    const help = say(app, '/help');
    assert.doesNotMatch(help, /&(?!(?:amp|lt|gt|quot);)/);
    assert.doesNotMatch(help, /\bBot\b/);
  });

  it('pruneLogs removes >30d rows across _seen, _perf, _notify_log via single setValues', () => {
    const { store, clock, ctx } = make();
    clock.set(2026, 10, 1, 10, 0, 0);
    ctx.Finbot._clock = clock;
    store.markSeen(1);
    store.recordPerf({ ts: clock().ts(), update_id: '1', total_ms: 100 });
    store.recordNotify({ ts: clock().ts(), update_id: '1', author_id: 1, recipient_id: 2, ok: 1 });

    clock.set(2026, 11, 15, 10, 0, 0);
    store.markSeen(2);
    store.recordPerf({ ts: clock().ts(), update_id: '2', total_ms: 90 });
    store.recordNotify({ ts: clock().ts(), update_id: '2', author_id: 1, recipient_id: 2, ok: 1 });

    const removed = store.pruneLogs(30);
    assert.equal(removed, 3);
    assert.equal(store.hasSeen(1), false);
    assert.equal(store.hasSeen(2), true);
    assert.equal(store._readAll_(ctx.Finbot.HIDDEN.perf).length, 1);
    assert.equal(store._readAll_(ctx.Finbot.HIDDEN.notifyLog).length, 1);
  });
});
