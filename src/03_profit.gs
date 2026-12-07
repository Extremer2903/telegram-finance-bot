/**
 * Per-item profit — port of finbot/profit.py (same rounding as Google Sheets ROUND).
 */
var Finbot = Finbot || {};

Finbot.Profit = (function () {
  var SOLD = 'Đã bán', OPEN = 'Còn tồn', PARTIAL = 'Bán một phần';

  function rowKey(r) {
    return r.item_key || ('#' + r.sheet_id);
  }

  function rowQty(r) {
    if (r.qty !== null && r.qty !== undefined && r.qty !== '') return parseInt(r.qty, 10);
    if (r.kind === 'biz_cost') return r.item_key ? 0 : 1;
    return 1;
  }

  function share(cost, units, q) {
    return Math.floor((2 * cost * units + q) / (2 * q));
  }

  function orderKey(r) {
    return [r.day, r.sheet_id !== null && r.sheet_id !== undefined ? r.sheet_id : 0];
  }

  function cmpOrder(a, b) {
    var aa = orderKey(a), bb = orderKey(b);
    if (aa[0] < bb[0]) return -1;
    if (aa[0] > bb[0]) return 1;
    return aa[1] - bb[1];
  }

  function compute(rows) {
    rows = rows.slice().sort(cmpOrder);
    var items = {};
    var itemOrder = [];
    var i, r, k, it;
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      if (r.kind !== 'biz_cost') continue;
      k = rowKey(r);
      it = items[k];
      if (!it) {
        it = items[k] = {
          key: k, name: r.note, brand: r.brand || '', sector: r.biz_category || '', type: r.item_type || '',
          buy_day: r.day, qty: 0, cost: 0, sold: 0, revenue: 0, cogs: 0, last_sale: null
        };
        itemOrder.push(k);
      }
      it.qty += rowQty(r);
      it.cost += Math.round(Number(r.amount));
    }
    var saleCogs = {}, unmatched = [];
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      if (r.kind !== 'biz_rev') continue;
      it = items[rowKey(r)];
      if (!it) { unmatched.push(r); continue; }
      var q = Math.max(1, it.qty);
      var before = it.sold, after = it.sold + rowQty(r);
      var c = share(it.cost, Math.min(after, q), q) - share(it.cost, Math.min(before, q), q);
      saleCogs[r.sheet_id] = c;
      it.sold = after;
      it.revenue += Math.round(Number(r.amount));
      it.cogs += c;
      it.last_sale = r.day;
    }
    itemOrder.forEach(function (key) {
      it = items[key];
      var qq = Math.max(1, it.qty);
      it.status = it.sold >= qq ? SOLD : (it.sold === 0 ? OPEN : PARTIAL);
      it.profit = it.sold === 0 ? null : it.revenue - it.cogs;
      it.inventory = it.cost - it.cogs;
    });
    var ordered = {};
    itemOrder.forEach(function (key) { ordered[key] = items[key]; });
    return [ordered, saleCogs, unmatched];
  }

  function remaining(item) {
    return Math.max(0, Math.max(1, item.qty) - item.sold);
  }

  function periodSummary(rows, d1, d2) {
    var upto = rows.filter(function (r) { return r.day <= d2; });
    var pack = compute(upto);
    var items = pack[0], saleCogs = pack[1], unmatched = pack[2];
    var inside = upto.filter(function (r) { return r.day >= d1; });
    var sales = inside.filter(function (r) { return r.kind === 'biz_rev' && saleCogs.hasOwnProperty(r.sheet_id); });
    var um = unmatched.filter(function (r) { return r.day >= d1; });
    var revenue = 0, cogs = 0, soldUnits = 0, newCapital = 0, inventory = 0, umRev = 0;
    sales.forEach(function (r) {
      revenue += Math.round(Number(r.amount));
      cogs += saleCogs[r.sheet_id];
      soldUnits += rowQty(r);
    });
    inside.forEach(function (r) { if (r.kind === 'biz_cost') newCapital += Math.round(Number(r.amount)); });
    Object.keys(items).forEach(function (k) { inventory += items[k].inventory; });
    um.forEach(function (r) { umRev += Math.round(Number(r.amount)); });
    return {
      sold_units: soldUnits, revenue: revenue, cogs: cogs, profit: revenue - cogs,
      new_capital: newCapital, inventory: inventory,
      unmatched_revenue: umRev, unmatched_count: um.length
    };
  }

  return {
    SOLD: SOLD, OPEN: OPEN, PARTIAL: PARTIAL,
    rowKey: rowKey, rowQty: rowQty, compute: compute,
    remaining: remaining, periodSummary: periodSummary
  };
})();
