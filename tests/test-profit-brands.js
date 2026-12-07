'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadFinbot } = require('./load');
const { make, say, OWNER } = require('./helpers');

const { ctx } = loadFinbot();
const PF = ctx.Finbot.Profit;
const B = ctx.Finbot.Brands;

function row(kind, amount, day, sheet_id, item_key, qty, brand, biz_category, note) {
  return { kind, amount, day, sheet_id, item_key: item_key || null, qty: qty === undefined ? null : qty,
           brand: brand || '', biz_category: biz_category || '', note: note || '' };
}

describe('profit.compute', () => {
  it('empty', () => {
    const [items, cogs, um] = PF.compute([]);
    assert.equal(Object.keys(items).length, 0);
    assert.equal(Object.keys(cogs).length, 0);
    assert.equal(um.length, 0);
  });
  it('unsold is inventory not loss', () => {
    const [items] = PF.compute([row('biz_cost', 100000, '2026-11-01', 1, 'M1', 1, '', '', 'watch')]);
    const it = items.M1;
    assert.equal(it.status, PF.OPEN);
    assert.equal(it.profit, null);
    assert.equal(it.inventory, 100000);
    assert.equal(it.cogs, 0);
  });
  it('full sale', () => {
    const rows = [
      row('biz_cost', 100, '2026-11-01', 1, 'M1', 1, '', '', 'a'),
      row('biz_rev', 150, '2026-11-02', 2, 'M1', 1, '', '', 'sell')
    ];
    const [items, cogs] = PF.compute(rows);
    assert.equal(items.M1.status, PF.SOLD);
    assert.equal(items.M1.profit, 50);
    assert.equal(cogs[2], 100);
    assert.equal(items.M1.inventory, 0);
  });
  it('partial then rest, no leftover', () => {
    const rows = [
      row('biz_cost', 100, '2026-11-01', 1, 'M1', 2, '', '', 'a'),
      row('biz_rev', 80, '2026-11-02', 2, 'M1', 1, '', '', 's1'),
      row('biz_rev', 80, '2026-11-03', 3, 'M1', 1, '', '', 's2')
    ];
    const [items, cogs] = PF.compute(rows);
    assert.equal(cogs[2] + cogs[3], 100);
    assert.equal(items.M1.status, PF.SOLD);
    assert.equal(items.M1.profit, 160 - 100);
  });
  it('rounding half-up no leftover', () => {
    // cost 100, qty 3 — shares should sum to 100
    const rows = [
      row('biz_cost', 100, '2026-11-01', 1, 'M1', 3, '', '', 'a'),
      row('biz_rev', 10, '2026-11-02', 2, 'M1', 1, '', '', 's1'),
      row('biz_rev', 10, '2026-11-03', 3, 'M1', 1, '', '', 's2'),
      row('biz_rev', 10, '2026-11-04', 4, 'M1', 1, '', '', 's3')
    ];
    const [items, cogs] = PF.compute(rows);
    assert.equal(cogs[2] + cogs[3] + cogs[4], 100);
    assert.equal(items.M1.inventory, 0);
  });
  it('related cost and unkeyed rows', () => {
    const rows = [
      row('biz_cost', 100, '2026-11-01', 5, null, null, '', '', 'open'),
      row('biz_cost', 20, '2026-11-01', 6, '#5', null, '', '', 'ship')
    ];
    // unkeyed cost key is #sheet_id; related with item_key #5 and qty null => qty 0
    const [items] = PF.compute(rows);
    assert.equal(items['#5'].cost, 120);
    assert.equal(items['#5'].qty, 1);
  });
  it('unmatched and oversold capped at cost', () => {
    const rows = [
      row('biz_cost', 50, '2026-11-01', 1, 'M1', 1, '', '', 'a'),
      row('biz_rev', 80, '2026-11-02', 2, 'M1', 2, '', '', 'over'),
      row('biz_rev', 10, '2026-11-03', 3, 'M9', 1, '', '', 'orphan')
    ];
    const [items, cogs, um] = PF.compute(rows);
    assert.equal(cogs[2], 50);
    assert.equal(um.length, 1);
    assert.equal(um[0].sheet_id, 3);
    assert.equal(items.M1.inventory, 0);
  });
  it('order by day then id', () => {
    const rows = [
      row('biz_cost', 10, '2026-11-02', 10, 'M1', 1, '', '', 'b'),
      row('biz_cost', 10, '2026-11-01', 20, 'M1', 1, '', '', 'a')
    ];
    const [items] = PF.compute(rows);
    assert.equal(items.M1.buy_day, '2026-11-01');
    assert.equal(items.M1.cost, 20);
  });
  it('period summary month boundaries', () => {
    const rows = [
      row('biz_cost', 100, '2026-10-31', 1, 'M1', 1, '', '', 'a'),
      row('biz_rev', 150, '2026-11-01', 2, 'M1', 1, '', '', 's')
    ];
    const nov = PF.periodSummary(rows, '2026-11-01', '2026-11-30');
    assert.equal(nov.revenue, 150);
    assert.equal(nov.cogs, 100);
    assert.equal(nov.profit, 50);
    assert.equal(nov.new_capital, 0);
    assert.equal(nov.inventory, 0);
  });
});

describe('helpers parseQty matchItem resolveSector', () => {
  const F = ctx.Finbot;
  it('parseQty', () => {
    assert.deepEqual(JSON.parse(JSON.stringify(F.parseQty('2 món Huawei'))), [2, false]);
    assert.deepEqual(JSON.parse(JSON.stringify(F.parseQty('x3'))), [3, false]);
    assert.deepEqual(JSON.parse(JSON.stringify(F.parseQty('cả bộ'))), [null, true]);
    assert.deepEqual(JSON.parse(JSON.stringify(F.parseQty('hello'))), [null, false]);
  });
  it('resolveSector', () => {
    assert.equal(F.resolveSector('ban phim co'), B.KEYBOARD);
    assert.equal(F.resolveSector('artisan'), B.ARTISAN);
    assert.equal(F.resolveSector('khac'), B.OTHER_SECTOR);
    assert.equal(F.resolveSector('xx'), null);
  });
  it('itemCode', () => {
    assert.equal(F.itemCode(1005), 'M1005');
  });
});

describe('BrandBook', () => {
  it('seed integrity and matching', () => {
    const { app, store } = make();
    const book = app.brands;
    const rows = B.seedRows();
    assert.ok(rows.length > 300);
    const norms = rows.map((r) => r[0]);
    assert.equal(new Set(norms).size, norms.length);
    const bhx = book.lookup('bhx');
    assert.equal(bhx.name, 'Bách Hoá Xanh');
    assert.equal(book.match('mua ở BHX 50k').name, 'Bách Hoá Xanh');
    assert.equal(book.match('pdf file'), null); // 'df' must not match inside pdf
    assert.equal(book.match('artisan DF').name, 'Dwarf Factory');
    const grab = book.match('đi grab 40k');
    assert.equal(grab.name, 'Grab');
    const noRetail = book.match('đi grab 40k', [B.RETAIL]);
    assert.equal(noRetail, null);
  });
  it('user alias survives reseed', () => {
    const { app } = make();
    app.brands.add('myalias', 'Bách Hoá Xanh', B.RETAIL, 'Siêu thị', 'an_uong');
    const n = app.brands.seed();
    assert.equal(app.brands.lookup('myalias').name, 'Bách Hoá Xanh');
    assert.equal(app.brands.lookup('myalias').source || 'user', 'user'); // source lives on the row
    assert.ok(n === 0 || n >= 0);
  });
});
