'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, addWife, OWNER, WIFE, STRANGER, visibleRows } = require('./helpers');

describe('access', () => {
  it('first start becomes owner', () => {
    const { app } = make({ owner: false });
    const out = say(app, '/start');
    assert.match(out, /chủ sổ/);
    assert.match(out, /Finbot/);
    const again = say(app, '/start');
    assert.match(again, /Finbot/);
    assert.doesNotMatch(again, /chủ sổ/);
  });
  it('strangers rejected', () => {
    const { app } = make();
    const out = say(app, 'ăn trưa 50k', STRANGER, 'Lạ');
    assert.match(out, /chưa thể phục vụ/);
    assert.match(say(app, '/today', STRANGER, 'Lạ'), /chưa thể phục vụ/);
  });
  it('invite flow, single use, expiry', () => {
    const { app, clock } = make();
    const { code, join } = addWife(app);
    assert.match(join, /Chào mừng/);
    assert.match(say(app, '/thanhvien'), /Vợ/);
    const reused = say(app, '/join ' + code, 1003, 'Người khác');
    assert.match(reused, /đã được dùng|không đúng/);
    const out = say(app, '/themthanhvien');
    const code2 = out.match(/<code>([A-Z0-9]{8})<\/code>/)[1];
    clock.add({ hours: 25 });
    assert.match(say(app, '/join ' + code2, 1003, 'Muộn'), /hết hạn/);
  });
  it('members list and remove', () => {
    const { app } = make();
    addWife(app);
    assert.match(say(app, '/thanhvien xoa 1002', WIFE, 'Vợ'), /Chỉ chủ sổ/);
    assert.match(say(app, '/thanhvien xoa ' + OWNER), /không thể tự xóa/);
    assert.match(say(app, '/thanhvien xoa 1002'), /Đã xóa thành viên/);
    assert.doesNotMatch(say(app, '/thanhvien'), /Vợ/);
  });
  it('unknown command and help', () => {
    const { app } = make();
    assert.match(say(app, '/foo'), /chưa hiểu lệnh/);
    const help = say(app, '/help');
    assert.match(help, /HƯỚNG DẪN ĐẦY ĐỦ/);
    for (const c of ['today', 'week', 'month', 'undo', 'budget', 'nhac', 'ban', 'von', 'kd']) {
      assert.match(help, new RegExp('/' + c));
    }
  });
});

describe('entries and undo', () => {
  it('free text confirmation and Thu/Chi rows', () => {
    const { app, store } = make();
    const out = say(app, 'ăn trưa 50k');
    assert.match(out, /Đã ghi <b>chi<\/b> 50\.000đ/);
    assert.match(out, /Ăn uống/);
    const chi = visibleRows(store, 'Chi');
    assert.equal(chi.length, 1);
    assert.equal(chi[0][0], 'SH-1000');
    assert.equal(chi[0][4], 50000);
    assert.equal(String(chi[0][5]).toLowerCase(), 'ăn uống');
    assert.equal(chi[0][chi[0].length - 1], 'Bot');
  });
  it('FX sentence writes income 28,600,000 to Thu as thu nhập khác', () => {
    const { app, store } = make();
    const out = say(app, 'bán 1200 đô Úc và 250 đô Mỹ, nhận về 28tr6');
    assert.match(out, /Đã ghi <b>thu<\/b> 28\.600\.000đ/);
    assert.match(out, /Thu nhập khác/i);
    const thu = visibleRows(store, 'Thu');
    assert.equal(thu.length, 1);
    assert.equal(thu[0][0], 'SH-1000');
    assert.equal(thu[0][3], 'Thu nhập');
    assert.equal(thu[0][4], 28600000);
    assert.equal(String(thu[0][5]).toLowerCase(), 'thu nhập khác');
  });
  it('bad free text', () => {
    const { app } = make();
    assert.match(say(app, 'xin chào'), /chưa thấy số tiền/);
    assert.match(say(app, 'ăn 0k'), /lớn hơn 0/);
  });
  it('html escaped', () => {
    const { app } = make();
    const out = say(app, 'mua <script> 50k');
    assert.match(out, /&lt;script&gt;/);
    assert.doesNotMatch(out, /<script>/);
  });
  it('undo own entries only', () => {
    const { app } = make();
    addWife(app);
    say(app, 'cafe 30k');
    say(app, 'phở 40k', WIFE, 'Vợ');
    const u1 = say(app, '/undo');
    assert.match(u1, /30\.000đ/);
    const u2 = say(app, '/undo', WIFE, 'Vợ');
    assert.match(u2, /40\.000đ/);
    assert.match(say(app, '/undo'), /chưa có khoản/);
  });
  it('recent', () => {
    const { app } = make();
    say(app, 'ăn trưa 50k');
    const out = say(app, '/recent');
    assert.match(out, /5 khoản gần nhất/);
    assert.match(out, /50\.000đ/);
  });
});

describe('reports', () => {
  it('empty and today/week/month', () => {
    const { app } = make();
    assert.match(say(app, '/today'), /Chưa có khoản/);
    say(app, 'ăn trưa 50k');
    say(app, 'lương +10tr');
    const today = say(app, '/today');
    assert.match(today, /Thu: 10\.000\.000đ/);
    assert.match(today, /Chi: 50\.000đ/);
    assert.match(say(app, '/week'), /7 ngày qua/);
    assert.match(say(app, '/month'), /Tháng 11\/2026/);
  });
  it('business is separate from household reports', () => {
    const { app, store } = make();
    say(app, 'ăn trưa 50k');
    const von = say(app, '/von 3tr Huawei watch');
    assert.match(von, /M1000/);
    const ban = say(app, '/ban 4tr Huawei watch');
    assert.match(ban, /lãi/);
    assert.doesNotMatch(say(app, '/today'), /3\.000\.000đ/);
    assert.match(say(app, '/kd'), /Doanh thu/);
    const chi = visibleRows(store, 'Chi');
    const keys = chi.map((r) => r[0]);
    assert.ok(keys.includes('SH-1000'));
    assert.ok(keys.includes('KD-1000'));
  });
  it('business bad input', () => {
    const { app } = make();
    assert.match(say(app, '/von'), /Cú pháp/);
    assert.match(say(app, '/ban abc'), /chưa thấy số tiền/);
  });
});

describe('budget', () => {
  it('set show clear and warnings', () => {
    const { app, store } = make();
    assert.match(say(app, '/budget 10tr'), /10\.000\.000đ/);
    const ns = visibleRows(store, 'Ngân sách');
    assert.ok(ns.some((r) => String(r[0]).toLowerCase() === 'tổng' && Number(r[1]) === 10000000));
    say(app, 'mua túi 8tr5');
    const out = say(app, 'cafe 100k');
    assert.match(out, /80%|chạm mốc/);
    say(app, 'mua áo 2tr');
    const over = say(app, '/budget');
    assert.match(over, /VƯỢT|hết 100%|đã dùng/i);
    assert.match(say(app, '/budget xoa'), /Đã bỏ ngân sách/);
  });
  it('category budget', () => {
    const { app, store } = make();
    const out = say(app, '/budget ăn uống 5tr');
    assert.match(out, /Ăn uống/);
    const ns = visibleRows(store, 'Ngân sách');
    assert.ok(ns.some((r) => String(r[0]).includes('ăn uống') && Number(r[1]) === 5000000));
    say(app, 'phở 5tr');
    const warn = say(app, 'bún 10k');
    assert.match(warn, /vượt mức|hết hạn mức|100%/);
    assert.match(say(app, '/budget ăn uống xoa'), /Đã bỏ ngân sách danh mục/);
  });
  it('shared household budget', () => {
    const { app } = make();
    addWife(app);
    say(app, '/budget 1tr');
    say(app, 'ăn 600k', WIFE, 'Vợ');
    const out = say(app, 'cafe 300k');
    assert.match(out, /80%|chạm mốc/);
  });
});

describe('advise and xaxi', () => {
  it('empty then content', () => {
    const { app } = make();
    assert.match(say(app, '/advise'), /chưa có dữ liệu/i);
    assert.match(say(app, '/xaxi'), /chưa có khoản chi xa xỉ/);
    say(app, 'lương +10tr');
    say(app, 'cafe 2tr');
    say(app, 'ăn trưa 1tr');
    const adv = say(app, '/advise');
    assert.match(adv, /Tỷ lệ tiết kiệm/);
    assert.match(say(app, '/xaxi'), /xa xỉ/i);
  });
});

describe('reminders', () => {
  it('add list delete', () => {
    const { app, store } = make();
    const out = say(app, '/nhac 5 tiền nhà 5tr');
    assert.match(out, /nhắc hẹn #1/);
    assert.match(out, /ngày 5 hằng tháng/);
    const list = say(app, '/nhac');
    assert.match(list, /tiền nhà/);
    const nh = visibleRows(store, 'Nhắc hẹn');
    assert.equal(nh.length, 1);
    assert.equal(nh[0][7], 'Đang bật');
    assert.match(say(app, '/nhac xoa 1'), /Đã xóa/);
    assert.equal(visibleRows(store, 'Nhắc hẹn')[0][7], 'Đã tắt');
  });
  it('due monthly after 8:00', () => {
    const { app, clock } = make();
    clock.set(2026, 11, 5, 7, 0, 0);
    say(app, '/nhac 5 tiền nhà 5tr');
    assert.equal(app.dueReminders().length, 0);
    clock.set(2026, 11, 5, 8, 0, 0);
    const due = app.dueReminders();
    assert.equal(due.length, 1);
    assert.match(due[0][1], /tiền nhà/);
    assert.equal(app.dueReminders().length, 0);
  });
  it('created same day after 8 starts next month', () => {
    const { app, clock } = make();
    clock.set(2026, 11, 5, 9, 0, 0);
    say(app, '/nhac 5 tiền nhà 5tr');
    assert.equal(app.dueReminders().length, 0);
    clock.set(2026, 12, 5, 8, 0, 0);
    assert.equal(app.dueReminders().length, 1);
  });
  it('once and catchup', () => {
    const { app, clock } = make();
    clock.set(2026, 11, 10, 9, 0, 0);
    say(app, ' /nhac 12/11 đóng học 3tr'.trim());
    clock.set(2026, 11, 12, 8, 0, 0);
    const due = app.dueReminders();
    assert.equal(due.length, 1);
    assert.equal(app.dueReminders().length, 0);
  });
  it('day 31 short month', () => {
    const { app, clock } = make();
    clock.set(2026, 1, 10, 12, 0, 0);
    say(app, '/nhac 31 tiền nhà 1tr');
    clock.set(2026, 2, 28, 8, 0, 0);
    const due = app.dueReminders();
    assert.equal(due.length, 1);
  });
  it('past date without year rolls next year', () => {
    const { app, clock } = make();
    clock.set(2026, 11, 15, 12, 0, 0);
    const out = say(app, '/nhac 01/11 đóng học 3tr');
    assert.match(out, /01\/11\/2027/);
  });
});

describe('sheet ids and schema', () => {
  it('ids start at 1000, never reused after undo', () => {
    const { app, store } = make();
    say(app, 'ăn 10k');
    say(app, '/undo');
    say(app, 'ăn 20k');
    const chi = visibleRows(store, 'Chi');
    assert.deepEqual(chi.map((r) => r[0]), ['SH-1001']);
  });
  it('history floor via sheet_max', () => {
    const { app, store } = make();
    store.setKv('sheet_max:SH', 50);
    store.setKv('sheet_seq:SH', 0);
    say(app, 'ăn 10k');
    assert.equal(visibleRows(store, 'Chi')[0][0], 'SH-1000');
  });
  it('does not write A:F of plan sheet', () => {
    const { app, ss } = make();
    say(app, '/budget 10tr');
    say(app, '/nhac 5 tiền nhà 5tr');
    const plan = ss.getSheetByName('Kế hoạch tài chính');
    for (let r = 1; r <= 10; r++) {
      for (let c = 1; c <= 6; c++) {
        assert.equal(plan.getRange(r, c, 1, 1).getValue(), '', 'A:F r' + r + 'c' + c);
      }
    }
  });
});

describe('item flow', () => {
  it('buy partial sell rest and related cost', () => {
    const { app } = make();
    const von = say(app, '/von 6tr bộ artisan 4 món');
    assert.match(von, /SL 4/);
    const code = von.match(/món <b>(M\d+)<\/b>/)[1];
    say(app, '/von 50k ship ' + code);
    const mid = say(app, '/ban 2tr 2 món ' + code);
    assert.match(mid, /Bán một phần|lãi/);
    const rest = say(app, '/ban 3tr cả bộ ' + code);
    assert.match(rest, /Đã bán|lãi/);
    assert.match(say(app, '/ton'), /Không còn hàng tồn/);
  });
  it('ambiguous sale then gan', () => {
    const { app } = make();
    say(app, '/von 1tr Huawei watch');
    say(app, '/von 2tr Garmin watch');
    const sale = say(app, '/ban 3tr watch');
    assert.match(sale, /chưa tính lãi|chưa xác định/i);
    const gan = say(app, '/gan M1000');
    assert.match(gan, /Đã gắn/);
  });
});

describe('brand category and thuonghieu', () => {
  it('brand sets category when unspecified', () => {
    const { app } = make();
    const out = say(app, 'bhx 200k');
    assert.match(out, /Ăn uống/);
    assert.match(out, /Bách Hoá Xanh/);
  });
  it('keyword wins', () => {
    const { app } = make();
    const out = say(app, 'đổ xăng grab 50k');
    assert.match(out, /Di chuyển/);
  });
  it('thuonghieu command', () => {
    const { app } = make();
    assert.match(say(app, '/thuonghieu bhx'), /Bách Hoá Xanh/);
    const add = say(app, '/thuonghieu them abcxyz = ABC Mart | Tiêu dùng & bán lẻ | Siêu thị');
    assert.match(add, /ABC Mart/);
    assert.match(say(app, '/thuonghieu xoa abcxyz'), /Đã xóa/);
  });
});
