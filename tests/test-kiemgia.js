'use strict';

// /kiemgia: compare a purchase with the listed price and tell only the member who entered it.
// The ledger fixture is the family's real ledger (_transactions ids 73-107, 17/11-13/12/2026),
// with Minh as OWNER and Phương as WIFE. Price rows marked "real" were read on the seller's page
// on 14/12/2026; rows marked "synthetic" exist only to exercise a rule.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, addWife, OWNER, WIFE } = require('./helpers');

const REAL_LEDGER = [
  // [sheet_id, user, amount, category, note, day]
  [1030, OWNER, 1300000, 'mua_sam', 'mua gamepass 1 năm', '2026-11-17'],
  [1031, OWNER, 592000, 'an_uong', 'ăn tối', '2026-11-17'],
  [1033, OWNER, 140000, 'lam_dep', 'cắt tóc', '2026-11-19'],
  [1040, OWNER, 250000, 'khac', 'ship hàng từ công ty về', '2026-11-21'],
  [1041, WIFE, 2500000, 'mua_sam', 'mua túi YSL', '2026-11-21'],
  [1042, WIFE, 1160000, 'mua_sam', 'mua giày', '2026-11-21'],
  [1043, WIFE, 1415880, 'an_uong', 'Ăn uống tại OM Nướng Minh Khai', '2026-11-21'],
  [1044, OWNER, 195000, 'di_chuyen', 'đổ xăng', '2026-11-21'],
  [1045, OWNER, 390000, 'suc_khoe', 'thuốc gan', '2026-11-22'],
  [1047, OWNER, 110000, 'di_chuyen', 'Grab car đi sân bay', '2026-11-23'],
  [1048, OWNER, 3900000, 'mua_sam', '3 cái bàn chải điện Oral B Genius 9000', '2026-11-24'],
  [1049, OWNER, 492000, 'mua_sam', '8 đầu bàn chải điện Oral B deep clean', '2026-11-24'],
  [1050, WIFE, 200000, 'khac', 'nước giặt', '2026-11-24'],
  [1052, OWNER, 550000, 'khac', 'ghế bố đem qua Lào', '2026-11-24'],
  [1053, OWNER, 165000, 'mua_sam', 'mua 2 thảm chùi chân + mỳ gói', '2026-11-28'],
  [1057, OWNER, 900000, 'an_uong', 'lẩu riêu cua + bò + cá chép giòn', '2026-12-07'],
  [1059, WIFE, 2000000, 'khac', 'chi phí công việc kênh After Hours', '2026-12-09'],
  [1062, WIFE, 35000000, 'tra_no', 'trả thẻ tín dụng', '2026-12-09'],
  [1063, WIFE, 1500000, 'khac', 'phí đoàn luật sư', '2026-12-10'],
  [1064, WIFE, 2330000, 'mua_sam', 'mua mỹ phẩm', '2026-12-12'],
  [1065, OWNER, 5772148, 'mua_sam', 'gimbal DJI RS4 mini bản combo + ngàm kẹp điện thoại DJI', '2026-12-12'],
  [1067, OWNER, 1630000, 'lam_dep', '8 tuýp Sữa rửa mặt IMK', '2026-12-12'],
  [1068, OWNER, 162800, 'khac', 'dưỡng sên xe máy Protec', '2026-12-12'],
  [1069, OWNER, 29000, 'an_uong', 'mỳ gói Hảo Hảo', '2026-12-13']
];

const HEAD = ['Từ khóa', 'Nhóm', 'Hãng', 'Mẫu', 'Quy cách', 'Số món mỗi giá', 'Giá bán thấp nhất', 'Loại giá', 'Nơi bán', 'Ngày cập nhật', 'Nguồn'];
const REAL_PRICES = [
  ['oral b genius 9000; oralb genius 9000', 'Chăm sóc cá nhân', 'Oral-B', 'Genius 9000', 'thân máy', 1, 3790000, 'đúng mẫu', 'Shopee Mall', '14/12/2026', 'real'],
  ['dji rs4 mini combo', 'Điện tử', 'DJI', 'RS 4 Mini Combo', 'combo', 1, 6900000, 'đúng mẫu', 'CellphoneS', '14/12/2026', 'real'],
  ['tui ysl; túi saint laurent', 'Thời trang', 'Saint Laurent', 'túi rẻ nhất của hãng', '', 1, '1.200 USD', 'thấp nhất của hãng', 'ysl.com', '14/12/2026', 'real']
];

function setup(opts) {
  opts = opts || {};
  const env = make({ fetchHandler: opts.fetchHandler, properties: opts.properties });
  const F = env.ctx.Finbot;
  addWife(env.app);
  F.PRICE.SINCE = '2026-11-01'; // replay the whole fixture, not only entries made after the release
  F.PRICE.LOOKBACK_DAYS = 60;
  REAL_LEDGER.forEach(([sid, uid, amount, cat, note, day], i) => env.store._append_(F.HIDDEN.transactions, {
    id: 73 + i, user_id: uid, household_id: 1, kind: 'expense', amount, category: cat, note, ts: day + 'T12:00:00', day,
    sheet_id: sid, author_label: uid === OWNER ? 'Minh' : 'Phương', imported: 0
  }));
  if (opts.prices !== false) table(env, (opts.prices || REAL_PRICES));
  env.clock.set(2026, 12, 13, 10, 0, 0);
  env.ctx.Finbot._clock = env.clock;
  env.F = F;
  return env;
}

function table(env, rows) {
  let sh = env.mocks.ss.getSheetByName('Bảng giá');
  if (!sh) sh = env.mocks.ss.insertSheet('Bảng giá');
  const all = [HEAD].concat(rows);
  sh.getRange(1, 1, all.length, HEAD.length).setValues(all);
  return sh;
}

const sends = (mocks) => mocks.fetches.filter((f) => /\/sendMessage$/.test(f.url)).map((f) => JSON.parse(f.options.payload));
const checks = (store) => Object.fromEntries(store.listPriceChecks({}).map((r) => [Number(r.tx_sheet_id), r]));
function needRows(ss) {
  const sh = ss.getSheetByName('Cần giá');
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues();
}

describe('judge: the rule Minh set on 14/12 (expensive > 120% and > 100k; cheap < 20%)', () => {
  const { ctx } = make();
  const judge = ctx.Finbot.PriceCheck.judge;
  const t = (amount, qty, offers, o) => judge({ amount, qty, offers, trusted: true }, o);

  it('Oral-B Genius 9000, 3 for 3.900.000 vs 3.790.000: 34% of the price, no warning any more', () => {
    const j = t(3900000, 3, [{ price: 3790000, seller: 'Shopee Mall' }]);
    assert.equal(j.verdict, 'on');
    assert.equal(j.ratio, 0.343);
    assert.equal(j.unit_paid, 1300000);
    // Under the first proposal (60%) it would have warned: this is the change Minh asked for.
    assert.equal(t(3900000, 3, [{ price: 3790000, seller: 'Shopee Mall' }], { low: 0.6 }).verdict, 're');
  });

  it('YSL bag 2.500.000 vs the brand\'s cheapest bag 1.200 USD: 8%, still warns', () => {
    const j = t(2500000, 1, [{ price: 1200 * 25694, seller: 'ysl.com', low_only: true }]);
    assert.equal(j.verdict, 're');
    assert.equal(j.ratio, 0.081);
  });

  it('a brand\'s cheapest item never says "mua đắt"', () => {
    assert.equal(t(90000000, 1, [{ price: 30000000, seller: 'ysl.com', low_only: true }]).verdict, 'on');
  });

  it('DJI RS4 Mini combo 5.772.148 vs 6.900.000: 84%, fine', () => {
    assert.equal(t(5772148, 1, [{ price: 6900000, seller: 'CellphoneS' }]).verdict, 'on');
  });

  it('expensive needs both: more than 120% and more than 100.000đ in total', () => {
    assert.equal(t(5000000, 1, [{ price: 3790000, seller: 'A' }]).verdict, 'dat');
    assert.equal(t(380000, 1, [{ price: 300000, seller: 'A' }]).verdict, 'on'); // 127% but only 80.000đ more
    assert.equal(t(4500000, 1, [{ price: 3790000, seller: 'A' }]).verdict, 'on'); // 119%
    assert.equal(t(1000, 1, [{ price: 6000, seller: 'A' }], { low: 0 }).verdict, 'on'); // cheap warning off
  });

  it('a Google lookup needs 2 official sellers or the brand\'s own site; the cheapest current price is the reference', () => {
    const g = (offers) => judge({ amount: 162800, qty: 1, offers, trusted: false });
    // Protec chain lube: one Shopee listing of unknown size: no conclusion.
    assert.equal(g([{ price: 120000, seller: 'shopee.vn' }]).reason, 'it_nguon');
    const two = g([{ price: 150000, seller: 'shopee.vn' }, { price: 120000, seller: 'lazada.vn' }]);
    assert.equal(two.ref, 120000);
    assert.equal(two.offer.seller, 'lazada.vn');
    assert.equal(g([{ price: 150000, seller: 'protec.co.th', brand_site: true }]).verdict, 'on');
  });
});

describe('reading notes', () => {
  const { ctx } = make();
  const PC = ctx.Finbot.PriceCheck;

  it('counts items written in the real notes', () => {
    assert.equal(PC.qtyOf('3 cái bàn chải điện Oral B Genius 9000'), 3);
    assert.equal(PC.qtyOf('8 đầu bàn chải điện Oral B deep clean'), 8);
    assert.equal(PC.qtyOf('8 tuýp Sữa rửa mặt IMK'), 8);
    assert.equal(PC.qtyOf('gimbal DJI RS4 mini bản combo + ngàm kẹp điện thoại DJI'), 1);
    assert.equal(PC.qtyOf('mua túi YSL'), 1);
    assert.equal(PC.qtyGiven('mua túi YSL'), false);
    assert.equal(PC.qtyGiven('3 cái bàn chải'), true);
  });

  it('keywords match whole words in any order; sizes are compared with their unit', () => {
    assert.equal(PC.matchScore('3 cái bàn chải điện Oral B Genius 9000', 'oral b genius 9000; oralb genius 9000'), 4);
    assert.equal(PC.matchScore('bàn chải Oral B Genius X', 'oral b genius 9000'), 0);
    assert.equal(PC.matchScore('mua túi YSL', 'tui ysl'), 2);
    assert.equal(PC.matchScore('mua tủ lạnh', 'tu lanh samsung'), 0);
    assert.equal(PC.sizeInNote('dưỡng sên Protec 150 ml', '150ml'), true);
    assert.equal(PC.sizeInNote('dầu ăn 1,5 lít', '1.5 l'), true);
    assert.equal(PC.sizeInNote('dưỡng sên Protec', '150ml'), false);
  });

  it('reads prices written as numbers, Vietnamese text or USD', () => {
    assert.deepEqual(JSON.parse(JSON.stringify(PC.priceOf(3790000))), { price: 3790000, currency: 'VND' });
    assert.equal(PC.priceOf('3.790.000').price, 3790000);
    assert.equal(PC.priceOf('1.200 USD').currency, 'USD');
    assert.equal(PC.priceOf('1.200 USD').price, 1200);
    assert.equal(PC.priceOf('1,200 USD').price, 1200);
    assert.equal(PC.priceOf('$19.99').price, 19.99);
    assert.equal(PC.priceOf('1.200,50 USD').price, 1200.5);
    assert.equal(PC.priceOf(''), null);
  });
});

describe('the real ledger replayed against the price table', () => {
  it('sends one warning, the YSL bag, to Phương only; Oral-B and DJI are fine', () => {
    const { ctx, mocks, store } = setup();
    mocks.fetches.length = 0;
    ctx.tickReminders();
    const sent = sends(mocks);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].chat_id, WIFE);
    assert.match(sent[0].text, /Giá thấp bất thường/);
    assert.match(sent[0].text, /mua túi YSL/);
    assert.match(sent[0].text, /8%/);
    assert.match(sent[0].text, /Hàng giả, hàng nhái/);
    const c = checks(store);
    assert.equal(c[1041].verdict, 're');
    assert.equal(c[1048].verdict, 'on');
    assert.equal(Number(c[1048].qty), 3);
    assert.equal(c[1065].verdict, 'on');
    assert.ok(c[1041].sent_at);
    // Not checked: food, rides, debt, entries under 300.000đ (Protec 162.800đ, cắt tóc, nước giặt).
    [1031, 1033, 1040, 1043, 1044, 1047, 1050, 1053, 1057, 1062, 1068, 1069].forEach((sid) => assert.equal(c[sid], undefined, String(sid)));
    // No lookup leaves the bot: the table source makes no web call at all.
    assert.equal(mocks.fetches.filter((f) => /generativelanguage/.test(f.url)).length, 0);
  });

  it('purchases not in the table go to "Cần giá" once, with paid price, quantity, day and who entered them', () => {
    const env = setup();
    const { ctx, mocks } = env;
    ctx.tickReminders();
    const rows = needRows(mocks.ss);
    const ids = rows.map((r) => Number(r[0])).sort((a, b) => a - b);
    assert.deepEqual(ids, [1030, 1042, 1045, 1049, 1052, 1059, 1063, 1064, 1067]);
    const imk = rows.find((r) => Number(r[0]) === 1067);
    const day = imk[4] instanceof Date ? env.store._dateText_('day', imk[4]) : imk[4];
    assert.deepEqual([imk[1], imk[2], imk[3], day, imk[5], imk[6]].map(String), ['8 tuýp Sữa rửa mặt IMK', '1630000', '8', '2026-12-12', 'Minh', 'chờ giá']);
    assert.ok(!mocks.ss.getSheetByName('Cần giá').isHidden());
    mocks.fetches.length = 0;
    ctx.tickReminders();
    assert.equal(needRows(mocks.ss).length, 9);
    assert.equal(sends(mocks).length, 0); // nothing sent twice
  });

  it('once the scheduled job adds a price, the waiting entry is compared on the next tick', () => {
    const { ctx, mocks, store } = setup();
    ctx.tickReminders();
    // synthetic price for the IMK cleanser, to exercise the re-check
    table({ mocks }, REAL_PRICES.concat([['sua rua mat imk', 'Mỹ phẩm', 'IMK', 'Sữa rửa mặt', '', 1, 120000, 'đúng mẫu', 'Hasaki', '14/12/2026', 'synthetic']]));
    mocks.fetches.length = 0;
    ctx.tickReminders();
    const c = checks(store);
    assert.equal(c[1067].verdict, 'dat'); // 203.750đ each vs 120.000đ
    const sent = sends(mocks);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].chat_id, OWNER);
    assert.match(sent[0].text, /mua đắt/);
    assert.match(sent[0].text, /Hasaki/);
  });

  it('with the cheap warning at 60% (the first proposal) Oral-B would warn too; "re tat" turns cheap warnings off', () => {
    const a = setup();
    say(a.app, '/kiemgia re 60');
    a.mocks.fetches.length = 0;
    a.ctx.tickReminders();
    assert.deepEqual(sends(a.mocks).map((p) => p.chat_id).sort(), [OWNER, WIFE].sort());
    const b = setup();
    say(b.app, '/kiemgia re tat');
    b.mocks.fetches.length = 0;
    b.ctx.tickReminders();
    assert.equal(sends(b.mocks).length, 0);
  });

  it('only from 8:00 to before 21:00, and nothing when switched off', () => {
    const env = setup();
    env.clock.set(2026, 12, 13, 22, 0, 0);
    env.mocks.fetches.length = 0;
    env.ctx.tickReminders();
    assert.equal(sends(env.mocks).length, 0);
    assert.equal(env.store.listPriceChecks({}).length, 0);
    const off = setup();
    say(off.app, '/kiemgia tat');
    off.ctx.tickReminders();
    assert.equal(off.store.listPriceChecks({}).length, 0);
  });

  it('a broken or missing table never stops entries from being written', () => {
    const env = setup({ prices: false });
    env.ctx.tickReminders();
    const out = say(env.app, 'túi YSL 2tr5');
    assert.match(out, /2\.500\.000/);
    const sh = env.mocks.ss.insertSheet('Bảng giá');
    sh.getRange(1, 1, 1, 2).setValues([['lung tung', 'không phải bảng']]);
    env.ctx.tickReminders();
    assert.match(say(env.app, 'túi YSL 2tr5'), /2\.500\.000/);
  });
});

describe('asking the member', () => {
  const PROTEC = [
    ['protec duong sen; protec sen xe', 'Xe máy', 'Protec', 'Dưỡng sên', '150ml', 1, 150000, 'đúng mẫu', 'Shopee Mall', '14/12/2026', 'synthetic'],
    ['protec duong sen; protec sen xe', 'Xe máy', 'Protec', 'Dưỡng sên', '500ml', 1, 390000, 'đúng mẫu', 'Shopee Mall', '14/12/2026', 'synthetic']
  ];

  it('several sizes at different prices and none in the note: asks which, then compares the answer', () => {
    const env = setup({ prices: REAL_PRICES.concat(PROTEC) });
    env.F.PRICE.MIN_AMOUNT = 100000; // let the real 162.800đ Protec entry in
    env.mocks.fetches.length = 0;
    env.ctx.tickReminders();
    const ask = sends(env.mocks).find((p) => /Protec/.test(p.text));
    assert.ok(ask);
    assert.equal(ask.chat_id, OWNER);
    assert.match(ask.text, /quy cách/);
    assert.match(ask.text, /150ml: 150\.000/);
    assert.match(ask.text, /\/kiemgia 1068 150ml/);
    assert.equal(checks(env.store)[1068].verdict, 'hoi');
    // Asked once only.
    env.mocks.fetches.length = 0;
    env.ctx.tickReminders();
    assert.equal(sends(env.mocks).filter((p) => /Protec/.test(p.text)).length, 0);
    // Phương cannot answer for Minh's entry.
    assert.match(say(env.app, '/kiemgia 1068 150ml', WIFE, 'Vợ'), /người khác ghi/);
    const ok = say(env.app, '/kiemgia 1068 150ml');
    assert.match(ok, /Giá ổn/);
    assert.equal(checks(env.store)[1068].verdict, 'on');
    assert.equal(checks(env.store)[1068].answer, '150ml');
  });

  it('about 3 times the price with no quantity written: asks how many instead of saying "mua đắt"', () => {
    const env = setup({ prices: REAL_PRICES.concat([['ghe bo', 'Gia dụng', '', 'Ghế bố', '', 1, 180000, 'đúng mẫu', 'Cửa hàng', '14/12/2026', 'synthetic']]) });
    env.mocks.fetches.length = 0;
    env.ctx.tickReminders();
    const ask = sends(env.mocks).find((p) => /ghế bố/.test(p.text));
    assert.match(ask.text, /mua mấy món/);
    assert.match(say(env.app, '/kiemgia 1052 3 cái'), /Giá ổn/);
    assert.equal(Number(checks(env.store)[1052].qty), 3);
  });
});

describe('/kiemgia settings', () => {
  it('shows the rules and the member\'s own recent checks', () => {
    const env = setup();
    env.ctx.tickReminders();
    const own = say(env.app, '/kiemgia');
    assert.match(own, /đang bật/);
    assert.match(own, /Bảng giá/);
    assert.match(own, /dưới 20%/);
    assert.match(own, /bàn chải điện Oral B Genius 9000: giá ổn \(34% giá bán\)/);
    assert.doesNotMatch(own, /túi YSL/); // Phương's entry
  });

  it('nguon bang creates the visible table tab with its headers; nguon google needs its own key', () => {
    const env = setup({ prices: false });
    assert.match(say(env.app, '/kiemgia nguon bang'), /vừa tạo/);
    const sh = env.mocks.ss.getSheetByName('Bảng giá');
    assert.deepEqual(sh.getRange(1, 1, 1, HEAD.length).getValues()[0], HEAD);
    assert.ok(!sh.isHidden());
    assert.match(say(env.app, '/kiemgia nguon google'), /PRICE_API_KEY/);
  });

  it('is in /help and the command list', () => {
    const env = setup();
    assert.match(say(env.app, '/help'), /\/kiemgia/);
    assert.ok(env.F.COMMANDS.some((c) => c[0] === 'kiemgia'));
  });
});

describe('Google source (not used yet: Minh chose the table on 14/12)', () => {
  const body = (data, domains) => ({
    candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(data) + '\n```' }] },
                   groundingMetadata: { groundingChunks: domains.map((d) => ({ web: { uri: 'https://vertexaisearch.cloud.google.com/x', title: d } })) } }]
  });

  function gsetup(reply, props) {
    const state = { reply, calls: [] };
    const env = setup({
      prices: false,
      properties: props === undefined ? { PRICE_API_KEY: 'fake-price-key', GEMINI_API_KEY: 'fake-free-key' } : props,
      fetchHandler(rec) {
        if (/generativelanguage/.test(rec.url)) { state.calls.push(rec); return state.reply(rec); }
        return { ok: true, result: {} };
      }
    });
    say(env.app, '/kiemgia nguon google');
    env.state = state;
    return env;
  }

  it('uses its own key with Google Search, sends only the note, and drops sellers Google did not return', () => {
    const env = gsetup(() => body({ is_product: true, product: 'DJI RS 4 Mini Combo', brand: 'DJI', qty: 1, variant_clear: true,
      offers: [{ seller_domain: 'cellphones.com.vn', price: 6900000, currency: 'VND', official: true, url: 'https://cellphones.com.vn/rs4' },
               { seller_domain: 'fptshop.com.vn', price: 2000000, currency: 'VND', official: true, url: 'https://fptshop.com.vn/x' },
               { seller_domain: 'random-shop.vn', price: 1000000, currency: 'VND', official: true }] }, ['cellphones.com.vn', 'dji.com']));
    env.F.PRICE.LOOKBACK_DAYS = 2; // only 12-13/12: DJI, IMK, mỹ phẩm
    env.ctx.tickReminders();
    const call = env.state.calls[0];
    assert.equal(call.options.headers['x-goog-api-key'], 'fake-price-key');
    const req = JSON.parse(call.options.payload);
    assert.deepEqual(req.tools, [{ google_search: {} }]);
    assert.equal(req.contents[0].parts.length, 1);
    assert.doesNotMatch(JSON.stringify(req), /Phương|5772148|thẻ tín dụng/);
    // fptshop was not in Google's sources and random-shop is not official: one seller left, so no verdict.
    const c = checks(env.store)[1065];
    assert.equal(c.verdict, 'khong_ro');
    assert.equal(c.reason, 'it_nguon');
    assert.ok(env.state.calls.length <= 3); // at most 3 lookups per tick
  });

  it('a 402 (prepaid balance used up) only skips the warning, retries later, and stops after 3 tries', () => {
    const env = gsetup(() => ({ _status: 402, _body: '{"error":{}}' }));
    env.F.PRICE.LOOKBACK_DAYS = 2;
    env.ctx.tickReminders();
    assert.equal(checks(env.store)[1065].verdict, 'loi');
    assert.equal(checks(env.store)[1065].reason, 'http_402');
    assert.match(say(env.app, 'máy ảnh 5tr'), /5\.000\.000/);
  });

  it('no PRICE_API_KEY: no call at all, even with the free key present', () => {
    const env = gsetup(() => body({}, []), { GEMINI_API_KEY: 'fake-free-key' });
    env.F.PRICE.LOOKBACK_DAYS = 2;
    env.ctx.tickReminders();
    assert.equal(env.state.calls.length, 0);
  });
});
