'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, addWife, OWNER, STRANGER, visibleRows } = require('./helpers');

const OWNER_ID = 1000000001;
const MEMBER_ID = 1000000002;

function chiLuxCol(store) {
  const chi = visibleRows(store, 'Chi');
  return chi;
}

describe('luxury rule: food/drink only above 3,000,000 per expense', () => {
  it('helper boundaries', () => {
    const { ctx } = make({ owner: false });
    const P = ctx.Finbot.Parsing;
    assert.equal(P.isLuxury('do_uong', 10000), false);
    assert.equal(P.isLuxury('an_uong', 3000000), false);
    assert.equal(P.isLuxury('an_uong', 3000001), true);
    assert.equal(P.isLuxury('do_uong', 3000000), false);
    assert.equal(P.isLuxury('do_uong', 3000001), true);
    assert.equal(P.isLuxury('mua_sam', 10000), false);
    assert.equal(P.isLuxury('mua_sam', 999999), false);
    assert.equal(P.isLuxury('mua_sam', 1000000), true);
    assert.equal(P.isLuxury('di_chuyen', 99000000), false);
    // explicit per-row value still wins
    assert.equal(P.rowIsLuxury({ kind: 'expense', category: 'do_uong', amount: 10000, luxury: 1 }), true);
    assert.equal(P.rowIsLuxury({ kind: 'expense', category: 'an_uong', amount: 9000000, luxury: 0 }), false);
    assert.equal(P.rowIsLuxury({ kind: 'expense', category: 'an_uong', amount: 9000000, luxury: '' }), true);
    assert.equal(P.rowIsLuxury({ kind: 'income', category: 'an_uong', amount: 9000000, luxury: null }), false);
  });
  it('bot reply, Chi "Thiết yếu" column and /xaxi follow the rule', () => {
    const { app, store } = make();
    const a = say(app, 'nước mía 10k');
    assert.match(a, /Cà phê &amp; đồ uống/);
    assert.doesNotMatch(a, /xa xỉ/);
    const b = say(app, 'lẩu 3tr');
    assert.doesNotMatch(b, /xa xỉ/);
    const c = say(app, 'ăn tối 3.000.001');
    assert.match(c, /💎 \(xa xỉ\)/);
    const chi = chiLuxCol(store);
    assert.equal(chi.length, 3);
    const cols = chi.map((r) => r.filter((v) => v === 'Xa xỉ' || v === 'Thiết yếu'));
    assert.deepEqual(cols, [['Thiết yếu'], ['Thiết yếu'], ['Xa xỉ']]);
    const x = say(app, '/xaxi');
    assert.match(x, /3\.000\.001đ/);
    assert.doesNotMatch(x, /nước mía/);
  });
});

describe('pronouns per Telegram user', () => {
  function setup() {
    const { make: mk } = require('./helpers');
    const env = mk({ owner: false });
    say(env.app, '/start', OWNER_ID, 'An Nguyen');
    const out = say(env.app, '/themthanhvien', OWNER_ID, 'An Nguyen');
    const code = out.match(/<code>([A-Z0-9]{8})<\/code>/)[1];
    env.join = say(env.app, '/join ' + code, MEMBER_ID, 'Lan');
    return env;
  }
  it('An is "anh", bot is "em"', () => {
    const { app } = setup();
    const outs = [say(app, '/start', OWNER_ID, 'An Nguyen'), say(app, '/foo', OWNER_ID, 'An Nguyen'),
      say(app, 'hello', OWNER_ID, 'An Nguyen'), say(app, '/undo', OWNER_ID, 'An Nguyen')].join('\n');
    assert.match(outs, /Em chào anh An Nguyen/);
    assert.match(outs, /Em chưa hiểu lệnh này\. Anh gõ \/help/);
    assert.match(outs, /Em chưa thấy số tiền/);
    assert.match(outs, /Anh gõ \/help để xem hướng dẫn nhé/);
    assert.doesNotMatch(outs.replace(/gia đình mình/g, ''), /mình|Mình|bạn|Bạn/);
    assert.doesNotMatch(outs, /\{\{/);
  });
  it('Lan is "chị"', () => {
    const { app, join } = setup();
    assert.match(join, /Mọi khoản chị ghi sẽ hiện tên chị/);
    assert.match(join, /Em chào chị Lan/);
    const outs = [say(app, '/advise', MEMBER_ID, 'Lan'), say(app, 'ăn 0k', MEMBER_ID, 'Lan'),
      say(app, '/help', MEMBER_ID, 'Lan'), say(app, '/join ABC', MEMBER_ID, 'Lan')].join('\n');
    assert.match(outs, /Chị ghi vài khoản/);
    assert.match(outs, /lớn hơn 0 chị nhé/);
    assert.match(outs, /xóa khoản <i>chị<\/i> vừa ghi/);
    assert.match(outs, /Chị đã ở trong sổ chung rồi/);
    assert.doesNotMatch(outs.replace(/gia đình mình/g, ''), /mình|Mình|bạn|Bạn/);
    assert.doesNotMatch(outs, /\{\{/);
  });
  it('stranger stays "bạn"; test owner id (not in map) also "bạn"', () => {
    const { app } = setup();
    const out = say(app, 'ăn trưa 50k', STRANGER, 'Lạ');
    assert.match(out, /em chưa thể phục vụ bạn/);
    assert.match(out, /Nếu bạn được mời, bạn gửi giúp em/);
    const { app: app2 } = make();
    assert.match(say(app2, '/foo', OWNER), /Em chưa hiểu lệnh này\. Bạn gõ/);
  });
  it('reminders are personalised per chat', () => {
    const { app, clock } = setup();
    say(app, '/nhac 16 tiền nhà 5tr', OWNER_ID, 'An Nguyen');
    clock.set(2026, 11, 16, 9, 0, 0);
    const due = app.dueReminders();
    const byChat = {};
    due.forEach((d) => { byChat[d[0]] = d[1]; });
    assert.match(byChat[OWNER_ID], /Đóng xong anh nhớ ghi lại giúp em nhé/);
    assert.match(byChat[MEMBER_ID], /Đóng xong chị nhớ ghi lại giúp em nhé/);
  });
  it('Script Property HONORIFICS overrides/extends the map', () => {
    const { ctx, app } = make();
    ctx.Finbot._honorCache = { '1001': 'cô' };
    assert.match(say(app, '/foo', OWNER), /Cô gõ \/help/);
    ctx.Finbot._honorCache = null;
  });
});

describe('groceries are always essential (An 17/11)', () => {
  const { make: mk } = require('./helpers');
  const P = mk({ owner: false }).ctx.Finbot.Parsing;
  const essential = ['Tiền chợ', '13/10 đồ ăn', 'tiền chợ tháng 11', 'đi chợ', 'chợ Bến Thành', 'tien cho',
    'di cho thang 11', 'Tiền đi chợ tháng 07 Eco', 'siêu thị', 'đi siêu thị cuối tuần', 'Bách Hóa Xanh',
    'bhx', 'co.op mart', 'Coopmart', 'WinMart', 'đồ ăn mua về nấu', 'thực phẩm tuần này', 'mua rau'];
  for (const note of essential) {
    it('5tr "' + note + '" is essential', () => {
      assert.equal(P.isGrocery(note), true, note);
      assert.equal(P.isLuxury('an_uong', 5000000, note), false, note);
      assert.equal(P.rowIsLuxury({ kind: 'expense', category: 'an_uong', amount: 5000000, note: note, luxury: null }), false);
    });
  }
  const mealsOut = ['ăn tối', 'lẩu Manwah', 'ăn tối cho mẹ', 'đặt đồ ăn Grab', 'đồ ăn nhà hàng', 'tiền cho con ăn tiệc',
    'buffet nướng', 'ăn tối Aeon', 'shopee food đồ ăn', 'ăn trưa'];
  for (const note of mealsOut) {
    it('3.5tr "' + note + '" stays luxury', () => {
      assert.equal(P.isGrocery(note), false, note);
      assert.equal(P.isLuxury('an_uong', 3500000, note), true, note);
    });
  }
  it('bot reply: grocery 5tr no 💎, restaurant 3tr5 💎', () => {
    const { app, store } = mk();
    assert.doesNotMatch(say(app, 'tiền chợ 5tr'), /xa xỉ/);
    assert.match(say(app, 'ăn tối 3tr5'), /💎 \(xa xỉ\)/);
    const chi = visibleRows(store, 'Chi').map((r) => r.filter((v) => v === 'Xa xỉ' || v === 'Thiết yếu')[0]);
    assert.deepEqual(chi, ['Thiết yếu', 'Xa xỉ']);
  });
});
