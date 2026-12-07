'use strict';
// Test hồi quy của Tester (21/11/2026): mỗi ca ứng với một lỗi trong local notes
// và local notes Viết trước khi dev sửa; ca nào fail nghĩa là lỗi còn.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, postEvent, telegramUpdate, OWNER } = require('./helpers');

const SECRET = 'test-webhook-secret';

function setup(opts) {
  const env = make(opts);
  env.clock.set(2026, 11, 21, 12, 0, 0);
  return env;
}
const txs = (env) => new env.ctx.Finbot.Store(env.mocks.ss).listTx({});
function record(env, text) {
  const before = txs(env).length;
  const reply = say(env.app, text);
  const added = txs(env).slice(before);
  return { reply, added };
}
const isAck = (res) => !!res && (res.content === 'ok' || /"userHtml":"ok"/.test(JSON.stringify(res)));
function safePost(env, upd) {
  try { return { res: env.ctx.doPost(postEvent(SECRET, upd)) }; } catch (e) { return { thrown: e }; }
}
function quiet(fn) {
  const o = console.error; const w = console.warn; const l = console.log;
  console.error = () => {}; console.warn = () => {}; console.log = () => {};
  try { return fn(); } finally { console.error = o; console.warn = w; console.log = l; }
}

describe('QA-T Finbot: đọc ngày (đồng hồ test 21/11/2026)', () => {
  it('"cf 35k hôm qua" ghi ngày 20/11, nhóm đồ uống (không phải quà tặng)', () => {
    const env = setup();
    const { added } = record(env, 'cf 35k hôm qua');
    assert.equal(added.length, 1);
    assert.equal(added[0].day, '2026-11-20');
    assert.equal(Number(added[0].amount), 35000);
    assert.notEqual(added[0].category, 'qua_tang');
  });

  it('"đổ xăng 80k 18/11" ghi ngày 18/11', () => {
    const env = setup();
    const { added } = record(env, 'đổ xăng 80k 18/11');
    assert.equal(added.length, 1);
    assert.equal(added[0].day, '2026-11-18');
    assert.equal(Number(added[0].amount), 80000);
  });

  it('"phở 50k 5/11/2025" ghi 50.000đ ngày 05/11/2025 (không phải 2.025đ)', () => {
    const env = setup();
    const { added } = record(env, 'phở 50k 5/11/2025');
    assert.equal(added.length, 1);
    assert.equal(Number(added[0].amount), 50000);
    assert.equal(added[0].day, '2025-11-05');
  });

  it('"50k 31/02" báo ngày không hợp lệ, không ghi', () => {
    const env = setup();
    const { reply, added } = record(env, 'cơm 50k 31/02');
    assert.equal(added.length, 0, `đã ghi: ${JSON.stringify(added)}`);
    assert.match(reply, /ngày/i);
  });

  it('"phở 50k ngày mai" không bị ghi vào hôm nay', () => {
    const env = setup();
    const { added } = record(env, 'phở 50k ngày mai');
    for (const t of added) assert.equal(t.day, '2026-11-22');
  });
});

describe('QA-T Finbot: số tiền và nhiều khoản', () => {
  it('"100$ quà" không được ghi thành 100.000đ', () => {
    const env = setup();
    const { added } = record(env, '100$ quà');
    assert.equal(added.length, 0, `đã ghi: ${JSON.stringify(added)}`);
  });

  it('"grab 20k, cơm 40k" ghi đủ 2 khoản', () => {
    const env = setup();
    const { added } = record(env, 'grab 20k, cơm 40k');
    assert.deepEqual(Array.from(added, (t) => Number(t.amount)).sort((a, b) => a - b), [20000, 40000]);
  });

  it('"1tỷ" phải hỏi xác nhận, chưa ghi ngay', () => {
    const env = setup();
    const { added } = record(env, 'mua đất 1tỷ');
    assert.equal(added.length, 0, `đã ghi ngay: ${JSON.stringify(added)}`);
  });
});

describe('QA-T Finbot: phân loại', () => {
  it('"quán nhậu 300k" là ăn uống, không phải mua sắm/xa xỉ (quán ≠ quần)', () => {
    const env = setup();
    const { reply, added } = record(env, 'quán nhậu 300k');
    assert.equal(added.length, 1);
    assert.equal(added[0].category, 'an_uong');
    assert.ok(!added[0].luxury, 'không được đánh dấu xa xỉ');
    assert.doesNotMatch(reply, /xa xỉ/i);
  });
});

describe('QA-T Finbot: webhook không được báo ok khi thất bại', () => {
  it('Sheet mở lỗi -> không trả ok, không đánh dấu đã xử lý; lần gửi lại ghi đúng 1 lần', () => {
    const env = setup();
    const SA = env.mocks.SpreadsheetApp;
    const origA = SA.getActive; const origO = SA.openById;
    SA.getActive = () => { throw new Error('Service Spreadsheets timed out'); };
    SA.openById = () => { throw new Error('Service Spreadsheets timed out'); };
    const upd = telegramUpdate(80001, 'phở 50k');
    const r1 = quiet(() => safePost(env, upd));
    SA.getActive = origA; SA.openById = origO;
    assert.ok(r1.thrown || !isAck(r1.res), 'đang trả ok dù Sheet lỗi -> Worker trả 200, Telegram không gửi lại');
    const before = txs(env).length;
    quiet(() => safePost(env, upd));
    quiet(() => safePost(env, upd));
    assert.equal(txs(env).length - before, 1, 'gửi lại phải được xử lý đúng 1 lần');
  });

  it('thiếu TELEGRAM_TOKEN -> không trả ok, update chưa bị tiêu thụ', () => {
    const env = setup({ properties: { TELEGRAM_TOKEN: null } });
    const upd = telegramUpdate(80002, 'phở 50k', { id: OWNER, first_name: 'Anh', last_name: 'Extremer' });
    const r1 = quiet(() => safePost(env, upd));
    assert.ok(r1.thrown || !isAck(r1.res), 'đang trả ok dù thiếu token');
    // Lần thực thi mới của Apps Script (biến toàn cục nạp lại), cùng Sheet, đã có token.
    const env2 = setup({ spreadsheet: env.mocks.ss });
    const before = txs(env2).length;
    const r2 = quiet(() => safePost(env2, upd));
    assert.ok(!r2.thrown && isAck(r2.res), `sau khi có token phải trả ok: ${JSON.stringify(r2.res)}`);
    assert.equal(txs(env2).length - before, 1, 'sau khi có token, gửi lại phải được xử lý');
  });
});
