'use strict';

// Finbot live bug 28/11/2026 17:52: "mua 2 thảm chùi chân + mỳ gói 165k" was recorded as 2.000đ + 165.000đ.
// A bare number before an item name is a QUANTITY, a part with no money merges into its neighbour, and
// Mua sắm is "xa xỉ" only from 1.000.000đ.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadFinbot } = require('./load');
const { make, say, visibleRows } = require('./helpers');

const { ctx } = loadFinbot();
const P = ctx.Finbot.Parsing;
const TODAY = new ctx.Finbot.TzDate(2026, 11, 28);

function parse(text) {
  const r = P.parseMessage(text, TODAY);
  return r && JSON.parse(JSON.stringify(r.entries.map((e) => [e.amount, e.category, e.note])));
}

describe('quantity before an item name is not money', () => {
  it('the original sentence is ONE entry of 165.000đ, Mua sắm', () => {
    assert.deepEqual(parse('mua 2 thảm chùi chân + mỳ gói 165k'), [[165000, 'mua_sam', 'mua 2 thảm chùi chân + mỳ gói']]);
  });
  it('the same sentence in other orders / separators stays one entry', () => {
    assert.deepEqual(parse('mỳ gói 165k + mua 2 thảm chùi chân'), [[165000, 'mua_sam', 'mỳ gói + mua 2 thảm chùi chân']]);
    assert.equal(parse('mua 2 thảm chùi chân, mỳ gói 165k').length, 1);
    assert.equal(parse('mua 2 thảm chùi chân và mỳ gói 165k').length, 1);
  });
  it('quantity variants', () => {
    assert.deepEqual(parse('mua 3 áo 450k'), [[450000, 'mua_sam', 'mua 3 áo']]);
    assert.deepEqual(parse('2 ly trà sữa 90k'), [[90000, 'do_uong', '2 ly trà sữa']]);
    assert.deepEqual(parse('ăn trưa 2 người 150 nghìn'), [[150000, 'an_uong', 'ăn trưa 2 người']]);
    assert.deepEqual(parse('3 cái ghế 800k'), [[800000, 'mua_sam', '3 cái ghế']]);
    assert.deepEqual(parse('x2 áo 100k'), [[100000, 'mua_sam', 'x2 áo']]);
    assert.deepEqual(parse('2 món + 1 món 50k'), [[50000, 'khac', '2 món + 1 món']]);
  });
  it('a lone quantity is not an amount (no 2.000đ / 3.000đ)', () => {
    assert.equal(parse('mua 2 thảm chùi chân'), null);
    assert.equal(parse('mua 3 cái'), null);
    assert.equal(parse('3 cái'), null);
  });
  it('several items still split when EACH has its own money', () => {
    assert.deepEqual(parse('cafe 30k + bánh mì 20k'), [[30000, 'do_uong', 'cafe'], [20000, 'an_uong', 'bánh mì']]);
    assert.deepEqual(parse('grab 20k, cơm 40k'), [[20000, 'di_chuyen', 'grab'], [40000, 'an_uong', 'cơm']]);
    assert.equal(parse('cơm 40, phở 50').length, 2);
  });
  it('an amount-less item joins its neighbour, the rest still split', () => {
    assert.deepEqual(parse('mua 2 thảm, mỳ gói, grab 20k, cafe 30k').map((e) => e[0]), [20000, 30000]);
  });
  it('legitimate amounts keep working', () => {
    assert.deepEqual(parse('tiền điện t9 1tr2'), [[1200000, 'hoa_don', 'tiền điện t9']]);
    assert.deepEqual(parse('ghế bố đem qua Lào 550k'), [[550000, 'mua_sam', 'ghế bố đem qua Lào']]);
    assert.equal(parse('cơm 40')[0][0], 40000);
    assert.equal(parse('35.000')[0][0], 35000);
    assert.equal(parse('1,5tr')[0][0], 1500000);
    assert.equal(parse('2tr5')[0][0], 2500000);
    assert.equal(parse('+500k lương')[0][0], 500000);
    assert.equal(parse('cafe 30 với bạn')[0][0], 30000);
  });
  it('"cơm 40k 50k" still reports multi_amount', () => {
    assert.throws(() => P.parseMessage('cơm 40k 50k', TODAY), (e) => e.code === 'multi_amount');
  });
});

describe('accented household keywords', () => {
  it('thảm / ghế / chăn / gối / nệm / rèm are Mua sắm; "tham quan" / "tham gia" are not', () => {
    for (const w of ['thảm', 'ghế', 'chăn', 'gối', 'nệm', 'rèm']) assert.equal(P.categorize('mua ' + w, false), 'mua_sam', w);
    assert.equal(P.categorize('ghế', false), 'mua_sam');
    assert.notEqual(P.categorize('tham quan', false), 'mua_sam');
    assert.notEqual(P.categorize('tham gia', false), 'mua_sam');
    assert.notEqual(P.categorize('ghe tham', false), 'mua_sam');
  });
});

describe('Mua sắm is luxury only from 1.000.000đ', () => {
  it('isLuxury / rowIsLuxury', () => {
    assert.equal(P.isLuxury('mua_sam', 2000), false);
    assert.equal(P.isLuxury('mua_sam', 165000), false);
    assert.equal(P.isLuxury('mua_sam', 999999), false);
    assert.equal(P.isLuxury('mua_sam', 1000000), true);
    assert.equal(P.isLuxury('mua_sam', 4000000), true);
    assert.equal(P.isLuxury('giai_tri', 50000), true);
    assert.equal(P.isLuxury('lam_dep', 50000), true);
    assert.equal(P.isLuxury('di_chuyen', 99000000), false);
    // live row id 92 has a blank luxury column: it is recomputed from category + amount
    assert.equal(P.rowIsLuxury({ kind: 'expense', category: 'mua_sam', amount: 165000, luxury: '', note: 'x' }), false);
    assert.equal(P.rowIsLuxury({ kind: 'expense', category: 'mua_sam', amount: 165000, luxury: null }), false);
    assert.equal(P.rowIsLuxury({ kind: 'expense', category: 'mua_sam', amount: 1500000, luxury: null }), true);
    assert.equal(P.rowIsLuxury({ kind: 'expense', category: 'mua_sam', amount: 165000, luxury: 1 }), true);
  });
  it('bot reply, Chi column and /xaxi follow the rule', () => {
    const { app, store } = make();
    const a = say(app, 'mua 2 thảm chùi chân + mỳ gói 165k');
    assert.match(a, /Đã ghi chi <b>165\.000đ<\/b>|165\.000đ/);
    assert.doesNotMatch(a, /xa xỉ/);
    assert.doesNotMatch(a, /Đã ghi 2 khoản/);
    const b = say(app, 'mua áo thun 999k');
    assert.doesNotMatch(b, /xa xỉ/);
    const c = say(app, 'mua áo khoác 1tr5');
    assert.match(c, /💎 \(xa xỉ\)/);
    const cols = visibleRows(store, 'Chi').map((r) => r.filter((v) => v === 'Xa xỉ' || v === 'Thiết yếu'));
    assert.deepEqual(cols.slice(0, 2), [['Thiết yếu'], ['Thiết yếu']]);
    assert.equal(cols.length, 3);
    assert.deepEqual(cols[2], ['Xa xỉ']);
  });
  it('/undo after a merged entry removes exactly that entry', () => {
    const { app, store } = make();
    say(app, 'mua 2 thảm chùi chân + mỳ gói 165k');
    assert.equal(visibleRows(store, 'Chi').length, 1);
    say(app, '/undo');
    assert.equal(visibleRows(store, 'Chi').length, 0);
  });
});
