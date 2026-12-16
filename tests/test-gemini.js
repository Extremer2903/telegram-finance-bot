'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, postEvent, visibleRows } = require('./helpers');

const OWNER_ID = 1000000001;
const MEMBER_ID = 1000000002;
const SECRET = 'test-webhook-secret';
const KEY = 'fake-gemini-key-123';

/** Gemini generateContent body whose single text part is `obj` as JSON. */
function geminiBody(obj) {
  return { candidates: [{ content: { role: 'model', parts: [{ text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] }, finishReason: 'STOP' }] };
}

function setup(opts) {
  opts = opts || {};
  const state = { gemini: () => geminiBody({ amount: 0, type: 'chi', category: 'khac', note: '', date: null, merchant: null }) };
  const properties = opts.noKey ? {} : { GEMINI_API_KEY: KEY };
  const env = make({
    owner: false,
    properties,
    fetchHandler(rec) {
      if (/generativelanguage\.googleapis\.com/.test(rec.url)) return state.gemini(rec);
      if (/\/getFile$/.test(rec.url)) return { ok: true, result: { file_path: 'photos/file_1.jpg' } };
      if (/api\.telegram\.org\/file\//.test(rec.url)) return { _status: 200, _bytes: [0xff, 0xd8, 0xff, 0xe0] };
      return { ok: true, result: {} };
    }
  });
  say(env.app, '/start', OWNER_ID, 'An Nguyen');
  const code = say(env.app, '/themthanhvien', OWNER_ID, 'An Nguyen').match(/<code>([A-Z0-9]{8})<\/code>/)[1];
  say(env.app, '/join ' + code, MEMBER_ID, 'Lan');
  env.state = state;
  env.mocks.fetches.length = 0;
  return env;
}

function user(id) { return id === MEMBER_ID ? { id, first_name: 'Lan' } : { id, first_name: 'An', last_name: 'Hoàng' }; }

function msgUpdate(updateId, uid, fields) {
  return { update_id: updateId, message: Object.assign({ message_id: updateId, chat: { id: uid, type: 'private' }, from: user(uid) }, fields) };
}

function cbUpdate(updateId, uid, data) {
  return {
    update_id: updateId,
    callback_query: { id: 'cb' + updateId, from: user(uid), data, message: { message_id: 77, chat: { id: uid, type: 'private' } } }
  };
}

const post = (env, upd) => env.ctx.doPost(postEvent(SECRET, upd));
const calls = (env, re) => env.mocks.fetches.filter((f) => re.test(f.url));
const payloads = (env, method) => calls(env, new RegExp('/' + method + '$')).map((f) => JSON.parse(f.options.payload));
// Household notices (🔔, to the other member) are covered in test-notify.js; here we read the sender's reply.
const lastText = (env) => { const p = payloads(env, 'sendMessage').filter((x) => !/^🔔/.test(x.text)); return p.length ? p[p.length - 1].text : ''; };
// doPost opens its own Store; read through a fresh one so tab caches are never stale.
const txs = (env, filter) => new env.ctx.Finbot.Store(env.mocks.ss).listTx(filter || {});
const lastPerf = (env) => { const rows = env.store._readAll_(env.ctx.Finbot.HIDDEN.perf); return rows[rows.length - 1]; };

describe('Gemini request format', () => {
  it('posts to generateContent with header key, JSON mode and a strict schema; key never in URL or logs', () => {
    const env = setup();
    env.state.gemini = () => geminiBody({ amount: 500000, type: 'chi', category: 'an_uong', note: 'ăn lẩu với vợ', date: '2026-11-14', merchant: null });
    const res = post(env, msgUpdate(10, OWNER_ID, { text: 'hôm qua ăn lẩu với vợ hết mấy tờ xanh' }));
    assert.equal(res.content, 'ok');
    const g = calls(env, /generativelanguage/);
    assert.equal(g.length, 1);
    assert.equal(g[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    assert.equal(g[0].options.headers['x-goog-api-key'], KEY);
    assert.equal(g[0].options.muteHttpExceptions, true);
    assert.doesNotMatch(g[0].url, new RegExp(KEY));
    const body = JSON.parse(g[0].options.payload);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'MINIMAL');
    const sch = body.generationConfig.responseJsonSchema;
    assert.deepEqual(sch.required.slice().sort(), ['amount', 'category', 'date', 'merchant', 'note', 'type']);
    assert.equal(sch.properties.amount.type, 'integer');
    assert.deepEqual(sch.properties.type.enum, ['chi', 'thu']);
    assert.deepEqual(sch.properties.category.enum, Object.keys(env.ctx.Finbot.Parsing.CATEGORIES));
    // only the message itself is sent, never the ledger
    assert.deepEqual(body.contents, [{ role: 'user', parts: [{ text: 'hôm qua ăn lẩu với vợ hết mấy tờ xanh' }] }]);
    assert.match(body.systemInstruction.parts[0].text, /Hôm nay là 2026-11-15/);
    const logs = env.mocks.Logger._logs.join('\n');
    assert.doesNotMatch(logs + JSON.stringify(env.store._readAll_(env.ctx.Finbot.HIDDEN.perf)), new RegExp(KEY));
  });
});

describe('text fallback', () => {
  it('parsed messages never call Gemini', () => {
    const env = setup();
    post(env, msgUpdate(11, OWNER_ID, { text: 'ăn trưa 50k' }));
    assert.equal(calls(env, /generativelanguage/).length, 0);
    assert.equal(visibleRows(env.store, 'Chi').length, 1);
  });

  it('unparsed text -> draft with buttons, nothing saved until Lưu', () => {
    const env = setup();
    env.state.gemini = () => geminiBody({ amount: 500000, type: 'chi', category: 'an_uong', note: 'ăn lẩu với vợ', date: '2026-11-14', merchant: null });
    post(env, msgUpdate(12, OWNER_ID, { text: 'hôm qua ăn lẩu với vợ hết mấy tờ xanh' }));
    assert.equal(visibleRows(env.store, 'Chi').length, 0);
    const sent = payloads(env, 'sendMessage').pop();
    assert.match(sent.text, /Em hiểu khoản này như sau/);
    assert.match(sent.text, /500\.000đ/);
    assert.match(sent.text, /14\/11\/2026/);
    assert.match(sent.text, /Anh bấm <b>Lưu<\/b>/);
    assert.deepEqual(sent.reply_markup.inline_keyboard[0].map((b) => b.callback_data), ['d:s:12', 'd:e:12', 'd:c:12']);
    assert.match(lastPerf(env).detail, /^ai=text gemini=\d+ms ok$/);

    post(env, cbUpdate(13, OWNER_ID, 'd:s:12'));
    const chi = visibleRows(env.store, 'Chi');
    assert.equal(chi.length, 1);
    assert.equal(chi[0][0], 'SH-1000');
    assert.equal(chi[0][4], 500000);
    assert.ok(chi[0].includes('Thiết yếu'));
    const tx = txs(env, {})[0];
    assert.equal(tx.day, '2026-11-14');
    assert.match(lastText(env), /Đã ghi <b>chi<\/b> 500\.000đ \(ngày 14\/11\/2026\)/);
    assert.equal(payloads(env, 'answerCallbackQuery').pop().text, 'Đã lưu');
    assert.deepEqual(payloads(env, 'editMessageReplyMarkup').pop().reply_markup, { inline_keyboard: [] });
  });

  it('category not in the list (or wrong kind) is re-derived locally', () => {
    const env = setup();
    env.state.gemini = () => geminiBody({ amount: 120000, type: 'chi', category: 'do_an_vat', note: 'đổ xăng xe máy', date: null, merchant: null });
    post(env, msgUpdate(14, OWNER_ID, { text: 'xăng xe đầy bình hôm nay' }));
    post(env, cbUpdate(15, OWNER_ID, 'd:s:14'));
    assert.equal(txs(env, {})[0].category, 'di_chuyen');
    env.state.gemini = () => geminiBody({ amount: 15000000, type: 'thu', category: 'an_uong', note: 'lương tháng', date: null, merchant: null });
    post(env, msgUpdate(16, OWNER_ID, { text: 'nhận lương tháng này rồi nhé' }));
    post(env, cbUpdate(17, OWNER_ID, 'd:s:16'));
    const inc = txs(env, { kind: 'income' })[0];
    assert.equal(inc.category, 'luong');
    assert.equal(inc.day, '2026-11-15');
  });

  it('no amount from Gemini or missing key -> old manual-entry hint, nothing saved', () => {
    const env = setup();
    post(env, msgUpdate(18, OWNER_ID, { text: 'chào em' }));
    assert.match(lastText(env), /Em chưa thấy số tiền/);
    assert.match(lastPerf(env).detail, /err:no_amount/);
    const env2 = setup({ noKey: true });
    post(env2, msgUpdate(19, OWNER_ID, { text: 'hôm qua ăn lẩu với vợ' }));
    assert.equal(calls(env2, /generativelanguage/).length, 0);
    assert.match(lastText(env2), /Em chưa thấy số tiền/);
    assert.match(lastPerf(env2).detail, /err:no_key/);
    assert.equal(visibleRows(env2.store, 'Chi').length, 0);
  });
});

describe('Gemini failures never crash the webhook', () => {
  const cases = [
    ['429 quota', () => ({ _status: 429, _body: { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } } }), 'quota'],
    ['500 error', () => ({ _status: 500, _body: 'oops' }), 'http_500'],
    ['bad JSON text', () => geminiBody('not json {'), 'bad_json'],
    ['non-JSON body', () => ({ _status: 200, _body: '<html>' }), 'bad_json'],
    ['blocked prompt', () => ({ promptFeedback: { blockReason: 'SAFETY' } }), 'blocked'],
    ['fetch timeout', () => { throw new Error('Timeout: generativelanguage'); }, 'fetch']
  ];
  for (const [name, handler, code] of cases) {
    it(name + ' -> polite reply with honorific, ok body, error code in _perf', () => {
      const env = setup();
      env.state.gemini = handler;
      const res = post(env, msgUpdate(20, MEMBER_ID, { text: 'mua đồ cho bé xong rồi' }));
      assert.equal(res.content, 'ok');
      assert.match(lastText(env), /Xin lỗi chị, em không đọc được tin này lúc này\. Chị gõ tay giúp em nhé/);
      assert.equal(lastPerf(env).detail, 'ai=text gemini=' + lastPerf(env).detail.match(/gemini=(\d+)ms/)[1] + 'ms err:' + code);
      assert.equal(visibleRows(env.store, 'Chi').length, 0);
    });
  }
});

describe('receipt photo flow', () => {
  const receipt = { amount: 356000, type: 'chi', category: 'an_uong', note: 'đi siêu thị', date: '2026-11-15', merchant: 'Bách Hoá Xanh' };
  const photo = [
    { file_id: 'small', width: 90, height: 120, file_size: 2000 },
    { file_id: 'large', width: 960, height: 1280, file_size: 150000 }
  ];

  it('largest size is downloaded via getFile and sent inline; draft shown, Lưu writes like a normal entry', () => {
    const env = setup();
    let geminiReq;
    env.state.gemini = (rec) => { geminiReq = JSON.parse(rec.options.payload); return geminiBody(receipt); };
    post(env, msgUpdate(30, OWNER_ID, { photo, caption: 'chợ tuần này' }));
    assert.deepEqual(payloads(env, 'getFile')[0], { file_id: 'large' });
    assert.equal(calls(env, /api\.telegram\.org\/file\/bottest-token-not-real\/photos\/file_1\.jpg$/).length, 1);
    const parts = geminiReq.contents[0].parts;
    assert.deepEqual(parts[0], { inlineData: { mimeType: 'image/jpeg', data: Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64') } });
    assert.match(parts[1].text, /chợ tuần này/);
    assert.match(geminiReq.systemInstruction.parts[0].text, /ảnh hoá đơn/);
    const sent = payloads(env, 'sendMessage').pop();
    assert.match(sent.text, /Em đọc hoá đơn được như sau/);
    assert.match(sent.text, /356\.000đ/);
    assert.match(sent.text, /Bách Hoá Xanh/);
    assert.equal(sent.reply_markup.inline_keyboard[0].length, 3);
    assert.equal(visibleRows(env.store, 'Chi').length, 0);
    assert.match(lastPerf(env).detail, /^ai=photo gemini=\d+ms ok$/);

    post(env, cbUpdate(31, OWNER_ID, 'd:s:30'));
    const chi = visibleRows(env.store, 'Chi');
    assert.equal(chi.length, 1);
    assert.equal(chi[0][0], 'SH-1000');
    assert.ok(chi[0].includes('Thiết yếu'), 'groceries stay thiết yếu');
    assert.equal(txs(env, {}).length, 1);
    // a second tap on the same draft does not write twice
    post(env, cbUpdate(32, OWNER_ID, 'd:s:30'));
    assert.equal(visibleRows(env.store, 'Chi').length, 1);
    assert.match(lastText(env), /hết hạn hoặc đã xử lý/);
  });

  it('image documents are read too; oversize and missing key are handled', () => {
    const env = setup();
    env.state.gemini = () => geminiBody(receipt);
    post(env, msgUpdate(33, OWNER_ID, { document: { file_id: 'doc1', mime_type: 'image/png', file_size: 50000 } }));
    assert.match(lastText(env), /Em đọc hoá đơn/);
    post(env, msgUpdate(34, OWNER_ID, { document: { file_id: 'pdf', mime_type: 'application/pdf' } }));
    assert.match(lastText(env), /chỉ đọc được tin nhắn chữ hoặc ảnh hoá đơn/);
    post(env, msgUpdate(35, OWNER_ID, { photo: [{ file_id: 'huge', width: 9000, height: 9000, file_size: 30 * 1024 * 1024 }] }));
    assert.match(lastText(env), /lớn quá/);
    const env2 = setup({ noKey: true });
    post(env2, msgUpdate(36, MEMBER_ID, { photo }));
    assert.match(lastText(env2), /Xin lỗi chị, em không đọc được ảnh hoá đơn lúc này/);
  });

  it('Huỷ discards; Sửa asks to retype; expired draft; callbacks from Lan say "chị"', () => {
    const env = setup();
    env.state.gemini = () => geminiBody(receipt);
    post(env, msgUpdate(40, MEMBER_ID, { photo }));
    assert.match(payloads(env, 'sendMessage').pop().text, /Chị bấm <b>Lưu<\/b>/);
    post(env, cbUpdate(41, MEMBER_ID, 'd:c:40'));
    assert.match(lastText(env), /Em đã huỷ/);
    assert.equal(payloads(env, 'answerCallbackQuery').pop().text, 'Đã huỷ');
    assert.equal(visibleRows(env.store, 'Chi').length, 0);

    post(env, msgUpdate(42, MEMBER_ID, { photo }));
    post(env, cbUpdate(43, MEMBER_ID, 'd:e:42'));
    assert.match(lastText(env), /Chị gõ lại khoản đúng giúp em nhé, ví dụ: <code>đi siêu thị 356\.000đ<\/code>/);
    assert.equal(payloads(env, 'answerCallbackQuery').pop().text, 'Gõ lại giúp em nhé');

    post(env, msgUpdate(44, MEMBER_ID, { photo }));
    env.mocks.cache.clear(); // CacheService TTL elapsed
    post(env, cbUpdate(45, MEMBER_ID, 'd:s:44'));
    assert.match(lastText(env), /đã hết hạn hoặc đã xử lý rồi chị\. Chị gửi lại ảnh/);
    assert.equal(visibleRows(env.store, 'Chi').length, 0);

    // An cannot confirm Lan's draft
    post(env, msgUpdate(46, MEMBER_ID, { photo }));
    const cq = cbUpdate(47, OWNER_ID, 'd:s:46');
    cq.callback_query.message.chat.id = MEMBER_ID;
    post(env, cq);
    assert.equal(visibleRows(env.store, 'Chi').length, 0);
  });

  it('unknown callback data is still answered and returns the ok body', () => {
    const env = setup();
    const res = post(env, cbUpdate(50, OWNER_ID, 'zzz'));
    assert.equal(res.content, 'ok');
    assert.equal(payloads(env, 'answerCallbackQuery').length, 1);
    assert.equal(calls(env, /sendMessage/).length, 0);
  });
});

describe('webhook registration', () => {
  it('setTelegramWebhook and enableReceiptButtons subscribe to callback_query without logging the URL', () => {
    const env = setup();
    env.ctx.setTelegramWebhook('https://script.google.com/macros/s/X/exec');
    assert.deepEqual(payloads(env, 'setWebhook').pop().allowed_updates, ['message', 'callback_query']);
    env.mocks.fetches.length = 0;
    const env2 = make({
      owner: false,
      fetchHandler(rec) {
        if (/getWebhookInfo$/.test(rec.url)) return { ok: true, result: { url: 'https://worker.example/?k=SECRETK', allowed_updates: ['message', 'callback_query'] } };
        return { ok: true, result: true };
      }
    });
    assert.equal(env2.ctx.enableReceiptButtons(), true);
    const set = payloads(env2, 'setWebhook')[0];
    assert.equal(set.url, 'https://worker.example/?k=SECRETK');
    assert.deepEqual(set.allowed_updates, ['message', 'callback_query']);
    assert.doesNotMatch(env2.mocks.Logger._logs.join('\n'), /SECRETK|worker\.example/);
  });
});

describe('/undo (regression: Sheets returns ts/day as Date objects)', () => {
  const receipt = { amount: 356000, type: 'chi', category: 'an_uong', note: 'đi siêu thị', date: '2026-11-14', merchant: 'BHX' };
  const textDraft = { amount: 500000, type: 'chi', category: 'an_uong', note: 'ăn lẩu với vợ', date: null, merchant: null };
  const photo = [{ file_id: 'p', width: 960, height: 1280, file_size: 150000 }];

  it('hidden-tab date cells come back as strings', () => {
    const env = setup();
    post(env, msgUpdate(60, OWNER_ID, { text: 'ăn trưa 50k' }));
    const raw = env.mocks.ss.getSheetByName('_transactions');
    const tsCell = raw.getRange(2, 8, 1, 2).getValues()[0];
    assert.ok(tsCell[0] instanceof Date, 'mock behaves like Sheets');
    const tx = txs(env)[0];
    assert.equal(tx.ts, '2026-11-15T12:00:00');
    assert.equal(tx.day, '2026-11-15');
  });

  for (const [who, uid, U] of [['An', OWNER_ID, 'Anh'], ['Lan', MEMBER_ID, 'Chị']]) {
    it('undo after a typed entry, a Gemini-text Lưu and a receipt Lưu (' + who + ')', () => {
      const env = setup();
      post(env, msgUpdate(61, uid, { text: 'ăn trưa 50k' }));
      post(env, msgUpdate(62, uid, { text: '/undo' }));
      assert.match(lastText(env), /^🗑️ Đã xóa khoản chi 50\.000đ — ăn trưa \(15\/11 12:00\)/);
      assert.equal(txs(env).length, 0);
      assert.equal(visibleRows(env.store, 'Chi').length, 0);

      env.state.gemini = () => geminiBody(textDraft);
      post(env, msgUpdate(63, uid, { text: 'đi ăn lẩu với vợ hôm nay' }));
      post(env, cbUpdate(64, uid, 'd:s:63'));
      env.state.gemini = () => geminiBody(receipt);
      post(env, msgUpdate(65, uid, { photo }));
      post(env, cbUpdate(66, uid, 'd:s:65'));
      assert.equal(txs(env).length, 2);
      post(env, msgUpdate(67, uid, { text: '/undo' }));
      assert.match(lastText(env), /Đã xóa khoản chi 356\.000đ — đi siêu thị \(14\/11 12:00\)/);
      post(env, msgUpdate(68, uid, { text: '/undo' }));
      assert.match(lastText(env), /Đã xóa khoản chi 500\.000đ — ăn lẩu với vợ \(15\/11 12:00\)/);
      assert.equal(txs(env).length, 0);
      assert.equal(visibleRows(env.store, 'Chi').length, 0);
      post(env, msgUpdate(69, uid, { text: '/undo' }));
      assert.equal(lastText(env), '📭 ' + U + ' chưa có khoản nào để xóa.');
      assert.doesNotMatch(payloads(env, 'sendMessage').map((p) => p.text).join('\n'), /gặp lỗi/);
    });
  }

  it('undo only removes the sender\'s own last entry', () => {
    const env = setup();
    post(env, msgUpdate(70, OWNER_ID, { text: 'cafe 30k' }));
    post(env, msgUpdate(71, MEMBER_ID, { text: 'ăn sáng 40k' }));
    post(env, msgUpdate(72, OWNER_ID, { text: '/undo' }));
    assert.match(lastText(env), /cafe/);
    assert.equal(JSON.stringify(txs(env).map((t) => t.note)), '["ăn sáng"]');
  });

  it('today report and reminders see Date-typed rows (same root cause)', () => {
    const env = setup();
    post(env, msgUpdate(73, OWNER_ID, { text: 'ăn trưa 50k' }));
    post(env, msgUpdate(74, OWNER_ID, { text: '/today' }));
    assert.match(lastText(env), /50\.000đ/);
    post(env, msgUpdate(75, OWNER_ID, { text: '/nhac 15 tiền nhà 5tr' }));
    env.ctx.Finbot._clock.set(2026, 12, 15, 8, 10);
    env.mocks.fetches.length = 0;
    const sentNow = () => calls(env, /sendMessage/).filter((f) => /tiền nhà/.test(f.options.payload)).length;
    env.ctx.tickReminders();
    assert.equal(sentNow(), 2, 'one reminder to each member');
    env.ctx.tickReminders();
    assert.equal(sentNow(), 2, 'not repeated on the next 10-minute tick');
  });
});
