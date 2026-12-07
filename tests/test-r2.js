'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { make, say, visibleRows } = require('./helpers');
const { loadFinbot } = require('./load');

const P = loadFinbot().Finbot.Parsing;
const cat = (t) => P.parseEntry(t).category;
const note = (t) => P.parseEntry(t).note;
const HEAD = ['Mã', 'Ngày', 'Nhóm', 'Loại', 'Số tiền', 'Danh mục'];
const TAIL = ['Nội dung', 'Người nhập', 'Ngành hàng', 'Thương hiệu', 'Loại hàng', 'Sản phẩm', 'Mã món', 'SL', 'Nguồn'];
const COLS = { Chi: HEAD.concat(['Thiết yếu'], TAIL), Thu: HEAD.concat(TAIL) };
const last = (store, tab) => { const r = visibleRows(store, tab).pop(); return (name) => r[COLS[tab].indexOf(name)]; };

describe('keywords: no bare "dien" / "mang" / "gas"', () => {
  it('electric appliances are shopping, not bills', () => {
    for (const t of ['bàn chải điện 3tr9', '3 cái bàn chải điện Oral B Genius 9000 giá 3tr9',
      '8 đầu bàn chải điện Oral B deep clean giá 492k', 'quạt điện 500k', 'nồi cơm điện 1tr2', 'đồ điện 200k']) {
      assert.equal(cat(t), 'mua_sam', t);
    }
  });
  it('real bills still land in Hóa đơn & nhà ở', () => {
    for (const t of ['tiền điện 800k', 'tien dien 500k', 'hoá đơn điện 700k', 'điện nước 600k', 'đóng tiền mạng 250k',
      'gói mạng 120k', 'cước mạng 200k', 'tiền gas 400k', 'đổi gas 450k', 'bình gas 400k', 'internet 220k', 'wifi 200k']) {
      assert.equal(cat(t), 'hoa_don', t);
    }
  });
  it('"mang về" is not an internet bill', () => {
    assert.notEqual(cat('mang về 50k'), 'hoa_don');
  });
});

describe('note drops the price word before the amount', () => {
  it('strips "giá", "với giá", "giá là"', () => {
    assert.equal(note('3 cái bàn chải điện Oral B Genius 9000 giá 3tr9'), '3 cái bàn chải điện Oral B Genius 9000');
    assert.equal(note('bánh mì với giá 20k'), 'bánh mì');
    assert.equal(note('áo giá là 300k'), 'áo');
  });
  it('keeps "giá" when it is the whole note or a real word', () => {
    assert.equal(note('giá đỗ 10k'), 'giá đỗ');
    assert.equal(note('giá vé xe 50k'), 'giá vé xe');
    assert.equal(note('cafe 30k giá rẻ'), 'cafe giá rẻ');
    assert.equal(note('giá 50k'), 'giá');
  });
  it('bot reply and sheet use the clean note and Mua sắm', () => {
    const { app, store } = make();
    const out = say(app, '8 đầu bàn chải điện Oral B deep clean giá 492k');
    assert.match(out, /Mua sắm/);
    assert.doesNotMatch(out, /clean giá/);
    const row = last(store, 'Chi');
    assert.equal(row('Nội dung'), '8 đầu bàn chải điện Oral B deep clean');
    assert.equal(String(row('Danh mục')).toLowerCase(), 'mua sắm');
  });
  it('Gemini path: note loses a trailing "giá" and the prompt sends appliances to mua_sam', () => {
    let prompt = '';
    const env = make({
      properties: { GEMINI_API_KEY: 'fake-gemini-key-123' },
      fetchHandler(rec) {
        prompt = rec.options.payload;
        const out = { amount: 3900000, type: 'chi', category: 'mua_sam', note: '3 cái bàn chải điện Oral B Genius 9000 giá', date: null, merchant: null };
        return { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(out) }] }, finishReason: 'STOP' }] };
      }
    });
    const r = env.ctx.Finbot.Gemini.fromText('3 cái bàn chải điện Oral B Genius 9000 giá 3tr9', env.clock());
    assert.equal(r.ok, true);
    assert.equal(r.draft.note, '3 cái bàn chải điện Oral B Genius 9000');
    assert.match(prompt, /bàn chải điện/);
  });
  it('/von and /ban notes drop it too', () => {
    const { app, store } = make();
    say(app, '/von giá 3tr Huawei watch');
    say(app, '/ban Huawei watch giá 4tr');
    assert.equal(last(store, 'Thu')('Nội dung'), 'Huawei watch');
  });
});

describe('Thu KD carries Loại hàng like Chi KD', () => {
  it('sale matched to a stock item copies its Loại hàng', () => {
    const { app, store } = make();
    say(app, '/von 3tr Huawei watch fit 5 pro');
    say(app, '/ban 4tr Huawei watch fit 5 pro');
    const chi = last(store, 'Chi');
    const thu = last(store, 'Thu');
    assert.equal(chi('Loại hàng'), 'đồng hồ');
    assert.equal(thu('Loại hàng'), 'đồng hồ');
    assert.equal(thu('Ngành hàng'), chi('Ngành hàng'));
  });
  it('sale by item code and extra cost on an item both get it', () => {
    const { app, store } = make();
    const code = say(app, '/von 6tr bộ artisan 4 món').match(/món <b>(M\d+)<\/b>/)[1];
    say(app, '/von 50k ship ' + code);
    say(app, '/ban 2tr 2 món ' + code);
    assert.equal(last(store, 'Chi')('Loại hàng'), 'artisan');
    assert.equal(last(store, 'Thu')('Loại hàng'), 'artisan');
  });
  it('/gan fills Loại hàng on an unmatched sale', () => {
    const { app, store } = make();
    const code = say(app, '/von 1tr bàn phím Keychron Q1').match(/món <b>(M\d+)<\/b>/)[1];
    say(app, '/ban 1tr5 món lạ');
    assert.equal(last(store, 'Thu')('Loại hàng'), '');
    say(app, '/gan ' + code);
    assert.equal(last(store, 'Thu')('Loại hàng'), 'keyboard');
  });
});
