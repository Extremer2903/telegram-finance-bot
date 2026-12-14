'use strict';

// /danhgia: 30 days after a big purchase the bot asks only the member who entered it.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, addWife, OWNER, WIFE, postEvent } = require('./helpers');

const KID = 1003; // a member with no private chat

function setup(opts) {
  opts = Object.assign({ properties: { HONORIFICS: JSON.stringify({ [OWNER]: 'anh', [WIFE]: 'chị' }) } }, opts);
  const env = make(opts);
  const F = env.ctx.Finbot;
  addWife(env.app);
  env.store.insertMember({ user_id: KID, household_id: 1, name: 'Bé', role: 'member', chat_id: '', joined_at: '2026-11-03T00:00:00' });
  let sid = 1060;
  let id = 1000;
  const tx = (uid, kind, amount, cat, note, day, extra) => env.store._append_(F.HIDDEN.transactions, Object.assign({
    id: ++id, user_id: uid, household_id: 1, kind, amount, category: cat, note, ts: day + 'T12:00:00', day,
    sheet_id: ++sid, author_label: uid === OWNER ? 'Anh Extremer' : 'Vợ', imported: 0
  }, extra || {}));
  tx(OWNER, 'expense', 5800000, 'mua_sam', 'máy ảnh', '2026-12-12');          // 1061 asked (owner)
  tx(WIFE, 'expense', 2300000, 'mua_sam', 'nồi chiên', '2026-12-12');         // 1062 asked (wife)
  tx(OWNER, 'expense', 1630000, 'lam_dep', 'kem dưỡng', '2026-12-12');        // 1063 asked (owner)
  tx(WIFE, 'expense', 35000000, 'tra_no', 'trả thẻ tín dụng', '2026-12-09');  // 1064 debt: never
  tx(WIFE, 'expense', 3000000, 'hoa_don', 'tiền nhà', '2026-12-05');         // 1065 bill: never
  tx(OWNER, 'expense', 5000000, 'tiet_kiem', 'gửi tiết kiệm', '2026-12-05');  // 1066 savings: never
  tx(OWNER, 'expense', 900000, 'an_uong', 'lẩu', '2026-12-07');               // 1067 below 1tr
  tx(OWNER, 'expense', 3900000, 'mua_sam', 'bàn chải điện', '2026-11-24');    // 1068 before 1/12/2026
  tx(WIFE, 'income', 14000000, 'luong', 'lương', '2026-12-09');               // 1069 income
  tx(0, 'expense', 5000000, 'an_uong', 'nhập cũ', '2026-12-02', { imported: 1 }); // 1070 imported
  tx(KID, 'expense', 2000000, 'giai_tri', 'vé xem phim', '2026-12-03');       // 1071 no private chat
  tx(OWNER, 'expense', 1000000, 'an_uong', 'ăn lẩu', '2026-12-02');           // 1072 exactly 1tr
  env.clock.set(2027, 1, 11, 8, 10, 0);
  env.F = F;
  return env;
}

const sidsOf = (list) => Array.from(list).map((d) => Number(d.tx.sheet_id)).sort((a, b) => a - b);
const sends = (mocks) => mocks.fetches.filter((f) => /\/sendMessage$/.test(f.url)).map((f) => JSON.parse(f.options.payload));

describe('/danhgia asks', () => {
  it('asks about big personal purchases 30 days later, each in the entering member chat', () => {
    const { app } = setup();
    const due = app.dueRatings();
    assert.deepEqual(sidsOf(due), [1061, 1062, 1063, 1072]);
    assert.ok(due.every((d) => d.chat_id === Number(d.tx.user_id)));
    const own = due.find((d) => Number(d.tx.sheet_id) === 1061);
    assert.match(own.text, /anh ghi khoản <b>máy ảnh<\/b>/);
    assert.match(due.find((d) => Number(d.tx.sheet_id) === 1062).text, /chị ghi khoản/);
    assert.deepEqual(Array.from(own.markup.inline_keyboard[0], (b) => b.callback_data), ['r:1:1061', 'r:2:1061', 'r:3:1061', 'r:4:1061', 'r:5:1061']);
    assert.equal(own.markup.inline_keyboard[1][0].callback_data, 'r:0:1061');
  });

  it('only from 8:00 to before 21:00, and only once 30 days have passed', () => {
    const { app, clock } = setup();
    clock.set(2027, 1, 10, 9, 0, 0);
    assert.deepEqual(sidsOf(app.dueRatings()), [1072]);
    clock.set(2027, 1, 11, 7, 50, 0);
    assert.equal(app.dueRatings().length, 0);
    clock.set(2027, 1, 11, 21, 30, 0);
    assert.equal(app.dueRatings().length, 0);
  });

  it('the 10-minute trigger sends each ask once and keeps it in a hidden _ratings tab', () => {
    const { ctx, mocks, store, clock } = setup();
    ctx.Finbot._clock = clock;
    mocks.fetches.length = 0;
    ctx.tickReminders();
    const sent = sends(mocks);
    assert.equal(sent.length, 4);
    assert.ok(sent.every((p) => p.reply_markup));
    assert.equal(sent.filter((p) => p.chat_id === WIFE).length, 1);
    assert.ok(sent.filter((p) => p.chat_id === OWNER).every((p) => !/nồi chiên/.test(p.text)));
    assert.equal(store.listRatings({}).length, 4);
    const tab = mocks.ss.getSheetByName('_ratings');
    assert.ok(tab && tab.isHidden());
    mocks.fetches.length = 0;
    ctx.tickReminders();
    assert.equal(sends(mocks).length, 0);
  });

  it('a failed send is not marked asked and is tried again the next day', () => {
    const { app, store, clock } = setup();
    app.dueRatings().forEach((d) => app.markRatingFailed(d));
    assert.equal(store.listRatings({}).length, 0);
    assert.equal(app.dueRatings().length, 0);
    clock.set(2027, 1, 12, 8, 0, 0);
    assert.equal(app.dueRatings().length, 4);
  });
});

describe('/danhgia answers', () => {
  function asked() {
    const env = setup();
    env.app.dueRatings().forEach((d) => env.app.markRatingAsked(d));
    return env;
  }

  it('only the member who entered the item can rate it', () => {
    const { app, store } = asked();
    let r = app.handleRatingAction(WIFE, WIFE, 'r:1:1061');
    assert.match(r.toast, /Không phải câu hỏi/);
    assert.equal(store.listRatings({ tx_sheet_id: 1061 })[0].score, null);
    r = app.handleRatingAction(OWNER, OWNER, 'r:2:1061');
    assert.equal(r.toast, 'Đã chấm 2/5');
    assert.match(r.text, /chưa đáng tiền/);
    assert.equal(Number(store.listRatings({ tx_sheet_id: 1061 })[0].score), 2);
    r = app.handleRatingAction(WIFE, WIFE, 'r:3:1071');
    assert.match(r.toast, /Không phải/);
    assert.equal(app.handleRatingAction(424242, 424242, 'r:3:1061').toast, '🔒');
    assert.equal(app.handleRatingAction(OWNER, OWNER, 'r:9:1061'), null);
  });

  it('skip stores 0; a deleted entry is not rated', () => {
    const { app, store } = asked();
    assert.equal(app.handleRatingAction(OWNER, OWNER, 'r:0:1072').toast, 'Đã bỏ qua');
    assert.equal(Number(store.listRatings({ tx_sheet_id: 1072 })[0].score), 0);
    store.deleteTx(store.listTx({}).find((t) => Number(t.sheet_id) === 1063).id);
    assert.equal(app.handleRatingAction(OWNER, OWNER, 'r:4:1063').toast, 'Khoản đã bị xoá');
  });

  it('button taps arrive through the webhook; group taps and draft buttons are unaffected', () => {
    const { ctx, app, store } = asked();
    const W = ctx.Finbot.Webhook;
    const cq = (uid, data, type) => ({ id: 'q', from: { id: uid }, data, message: { message_id: 5, chat: { id: type === 'group' ? -100 : uid, type: type || 'private' } } });
    assert.equal(W.processCallback(app, cq(WIFE, 'r:3:1062')).toast, 'Đã chấm 3/5');
    assert.equal(Number(store.listRatings({ tx_sheet_id: 1062 })[0].score), 3);
    assert.equal(W.processCallback(app, cq(OWNER, 'r:3:1061', 'group')), null);
    assert.match(JSON.stringify(W.processCallback(app, cq(OWNER, 'd:s:abc'))), /hết hạn/i);
  });

  it('a tap through doPost is answered and the buttons are removed', () => {
    const { ctx, mocks, app } = asked();
    mocks.fetches.length = 0;
    ctx.doPost(postEvent('test-webhook-secret', {
      update_id: 777001,
      callback_query: { id: 'cq1', from: { id: OWNER }, data: 'r:5:1061', message: { message_id: 9, chat: { id: OWNER, type: 'private' } } }
    }));
    const methods = mocks.fetches.map((f) => f.url.split('/').pop());
    assert.ok(methods.includes('answerCallbackQuery'));
    assert.equal(Number(app.store.listRatings({ tx_sheet_id: 1061 })[0].score), 5);
  });
});

describe('/danhgia command', () => {
  it('summary by category and by member, own lowest items, threshold line', () => {
    const { app, clock } = setup();
    app.dueRatings().forEach((d) => app.markRatingAsked(d));
    app.handleRatingAction(OWNER, OWNER, 'r:2:1061');
    app.handleRatingAction(WIFE, WIFE, 'r:5:1062');
    app.handleRatingAction(OWNER, OWNER, 'r:0:1072');
    clock.set(2027, 1, 12, 9, 0, 0);
    const out = say(app, '/danhgia 2026');
    assert.match(out, /Đã chấm 2 món/);
    assert.match(out, /<b>3,5\/5<\/b> • 2 món, 1 món hối tiếc/);
    assert.match(out, /Anh Extremer: 2\/5 \(1 món\)/);
    assert.match(out, /Vợ: 5\/5 \(1 món\)/);
    assert.match(out, /2\/5 máy ảnh/);
    assert.doesNotMatch(out, /nồi chiên/);
    assert.match(out, /còn 1 món chưa chấm/);
    assert.match(out, /chi từ 1\.000\.000đ/);
    assert.match(say(app, '/danhgia'), /năm 2027[\s\S]*Chưa có món nào/);
  });

  it('threshold can be changed; bad input is explained', () => {
    const { app } = setup();
    assert.match(say(app, '/danhgia muc 2tr'), /2\.000\.000đ/);
    assert.equal(app.rateMin(1), 2000000);
    assert.match(say(app, '/danhgia muc', WIFE, 'Vợ'), /2\.000\.000đ/);
    assert.match(say(app, '/danhgia muc abc'), /chưa hợp lệ/);
    assert.match(say(app, '/danhgia linh tinh'), /Cú pháp/);
    assert.deepEqual(sidsOf(app.dueRatings()), [1061, 1062]);
  });

  it('is listed in /help and the command menu', () => {
    const { ctx } = setup();
    assert.ok(ctx.Finbot.HELP_TEXT.includes('/danhgia'));
    assert.ok(ctx.Finbot.COMMANDS.some((c) => c[0] === 'danhgia'));
  });
});
