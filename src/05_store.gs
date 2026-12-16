/**
 * Sheet-backed store. Visible tabs Thu / Chi / Kế hoạch tài chính are the ledger
 * the owner sees. Hidden tabs prefixed '_' hold extra state. A:F of the plan
 * sheet is never written.
 */
var Finbot = Finbot || {};

Finbot.HIDDEN = {
  households: '_households',
  members: '_members',
  invites: '_invites',
  kv: '_kv',
  transactions: '_transactions',
  budgets: '_budgets',
  catBudgets: '_cat_budgets',
  reminders: '_reminders',
  brands: '_brand_aliases',
  nameAliases: '_name_aliases',
  seen: '_seen',
  perf: '_perf',
  notifyLog: '_notify_log'
};

Finbot.HEADERS = {};
Finbot.HEADERS[Finbot.HIDDEN.households] = ['id', 'owner_id', 'created_at'];
Finbot.HEADERS[Finbot.HIDDEN.members] = ['user_id', 'household_id', 'name', 'role', 'chat_id', 'joined_at', 'sheet_name'];
Finbot.HEADERS[Finbot.HIDDEN.invites] = ['code', 'household_id', 'created_by', 'expires_at', 'used_by'];
Finbot.HEADERS[Finbot.HIDDEN.kv] = ['k', 'v'];
Finbot.HEADERS[Finbot.HIDDEN.notifyLog] = ['ts', 'update_id', 'author_id', 'recipient_id', 'ok', 'error_code', 'error'];
Finbot.HEADERS[Finbot.HIDDEN.transactions] = [
  'id', 'user_id', 'household_id', 'kind', 'amount', 'category', 'note', 'ts', 'day',
  'sheet_id', 'author_label', 'imported', 'luxury', 'brand', 'item_type', 'product',
  'biz_category', 'item_key', 'qty'
];
Finbot.HEADERS[Finbot.HIDDEN.budgets] = ['household_id', 'amount'];
Finbot.HEADERS[Finbot.HIDDEN.catBudgets] = ['household_id', 'category', 'amount'];
Finbot.HEADERS[Finbot.HIDDEN.reminders] = [
  'id', 'household_id', 'user_id', 'chat_id', 'day_of_month', 'once_date', 'content',
  'amount', 'last_sent', 'active', 'created_at', 'sheet_id'
];
Finbot.HEADERS[Finbot.HIDDEN.brands] = ['alias_norm', 'alias', 'brand', 'sector', 'subsector', 'spend_category', 'source'];
Finbot.HEADERS[Finbot.HIDDEN.nameAliases] = ['household_id', 'label', 'role'];
Finbot.HEADERS[Finbot.HIDDEN.seen] = ['update_id', 'seen_at'];
Finbot.HEADERS[Finbot.HIDDEN.perf] = [
  'ts', 'update_id', 'total_ms', 'open_ms', 'seen_ms', 'brands_ms', 'handle_ms', 'send_ms', 'detail'
];

Finbot.INT_FIELDS = {
  id: 1, user_id: 1, household_id: 1, amount: 1, sheet_id: 1, imported: 1, luxury: 1,
  qty: 1, chat_id: 1, created_by: 1, used_by: 1, day_of_month: 1, owner_id: 1, active: 1
};

/**
 * Sheets turns ISO strings written with setValues() into date cells, so getValues() returns
 * Date objects for these hidden-tab fields (seen live on _transactions ts/day since 13/11/2026).
 * _readAll_ turns them back into the strings the code compares: date-only fields -> YYYY-MM-DD,
 * the rest -> YYYY-MM-DDTHH:MM:SS in the spreadsheet's time zone.
 */
Finbot.DATE_ONLY_FIELDS = { day: 1, once_date: 1, last_sent: 1 };
Finbot.DATETIME_FIELDS = { ts: 1, seen_at: 1, created_at: 1, joined_at: 1, expires_at: 1 };

Finbot.Store = function (ss) {
  this.ss = ss;
  this._sheetCache = {};
  this._tabCache = {};
  this._ensured = false;
  this.ensure();
};

Finbot.Store.open = function () {
  var ss = null;
  var props = (typeof PropertiesService !== 'undefined')
    ? PropertiesService.getScriptProperties() : null;
  var id = props ? (props.getProperty('SPREADSHEET_ID') || '') : '';
  if (id && typeof SpreadsheetApp !== 'undefined') {
    ss = SpreadsheetApp.openById(id);
  } else if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.getActive) {
    ss = SpreadsheetApp.getActive();
  }
  if (!ss) throw new Error('No spreadsheet: bind the script to the sheet or set SPREADSHEET_ID');
  return new Finbot.Store(ss);
};

Finbot.Store.prototype.ensure = function () {
  if (this._ensured) return;
  var schemaKey = Finbot.CACHE.SCHEMA + '_' + Object.keys(Finbot.HEADERS).length;
  if (Finbot.cacheGet && Finbot.cacheGet(schemaKey) === '1') {
    this._ensured = true;
    return;
  }
  var S = Finbot.Schema;
  this._ensureHidden_();
  this._ensureTab_(S.TAB_INCOME, S.COLUMNS[S.TAB_INCOME], 1);
  this._ensureTab_(S.TAB_EXPENSE, S.COLUMNS[S.TAB_EXPENSE], 1);
  this._ensurePlan_();
  this._ensured = true;
  if (Finbot.cachePut) Finbot.cachePut(schemaKey, '1');
};

Finbot.Store.prototype._sheet_ = function (name) {
  if (!this._sheetCache) this._sheetCache = {};
  if (Object.prototype.hasOwnProperty.call(this._sheetCache, name)) return this._sheetCache[name];
  var sh = this.ss.getSheetByName(name);
  this._sheetCache[name] = sh;
  return sh;
};

Finbot.Store.prototype._createSheet_ = function (name) {
  var sh = this.ss.insertSheet(name);
  if (!this._sheetCache) this._sheetCache = {};
  this._sheetCache[name] = sh;
  return sh;
};

Finbot.Store.prototype._invalidate_ = function (tab) {
  if (this._tabCache) delete this._tabCache[tab];
  if (tab === Finbot.HIDDEN.brands && Finbot.cacheRemove) Finbot.cacheRemove(Finbot.CACHE.BRANDS);
};

Finbot.Store.prototype._ensureHidden_ = function () {
  var names = Object.keys(Finbot.HEADERS);
  for (var i = 0; i < names.length; i++) {
    var name = names[i];
    var sh = this._sheet_(name);
    if (!sh) {
      sh = this._createSheet_(name);
      try { if (sh.hideSheet) sh.hideSheet(); } catch (e) {}
    }
    var headers = Finbot.HEADERS[name];
    var existing = sh.getLastRow() >= 1 ? sh.getRange(1, 1, 1, headers.length).getValues()[0] : [];
    var missing = !existing.length || String(existing[0] || '') !== headers[0];
    if (missing) sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
};

Finbot.Store.prototype._ensureTab_ = function (name, headers, headerRows) {
  var sh = this._sheet_(name);
  if (!sh) sh = this._createSheet_(name);
  var existing = sh.getLastRow() >= 1 ? sh.getRange(1, 1, 1, headers.length).getValues()[0] : [];
  if (!existing.length || String(existing[0] || '') !== headers[0]) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
};

Finbot.Store.prototype._ensurePlan_ = function () {
  var S = Finbot.Schema;
  var sh = this._sheet_(S.PLAN_SHEET);
  if (!sh) sh = this._createSheet_(S.PLAN_SHEET);
  // Title + header for Ngân sách (H:I) and Nhắc hẹn (N:U). Never touch A:F.
  var h2 = sh.getRange(2, 8, 1, 2).getValues()[0];
  if (String(h2[0] || '') !== S.COLUMNS[S.TAB_BUDGET][0]) {
    sh.getRange(1, 8, 1, 2).setValues([['Ngân sách', '']]);
    sh.getRange(2, 8, 1, 2).setValues([S.COLUMNS[S.TAB_BUDGET]]);
  }
  var n2 = sh.getRange(2, 14, 1, 8).getValues()[0];
  if (String(n2[0] || '') !== S.COLUMNS[S.TAB_REMINDER][0]) {
    sh.getRange(1, 14, 1, 8).setValues([['Nhắc hẹn', '', '', '', '', '', '', '']]);
    sh.getRange(2, 14, 1, 8).setValues([S.COLUMNS[S.TAB_REMINDER]]);
  }
};

/* ---------- generic hidden-table helpers ---------- */

Finbot.Store.prototype._readAll_ = function (tab) {
  if (this._tabCache && this._tabCache[tab]) return this._tabCache[tab];
  if (tab === Finbot.HIDDEN.brands && Finbot.cacheGet) {
    var raw = Finbot.cacheGet(Finbot.CACHE.BRANDS);
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (!this._tabCache) this._tabCache = {};
        this._tabCache[tab] = parsed;
        return parsed;
      } catch (e) {}
    }
  }
  var headers = Finbot.HEADERS[tab];
  var sh = this._sheet_(tab);
  if (!sh) return [];
  var last = sh.getLastRow();
  if (last <= 1) {
    if (!this._tabCache) this._tabCache = {};
    this._tabCache[tab] = [];
    return this._tabCache[tab];
  }
  var vals = sh.getRange(2, 1, last - 1, headers.length).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    if (Finbot.blank(vals[i][0]) && vals[i].every(Finbot.blank)) continue;
    var row = { _row: i + 2 };
    for (var j = 0; j < headers.length; j++) {
      var h = headers[j], v = vals[i][j];
      if (Finbot.INT_FIELDS[h]) {
        row[h] = (v === '' || v === null || v === undefined) ? null : Number(v);
      } else {
        row[h] = v === undefined || v === null ? '' : v;
        if (row[h] instanceof Date) row[h] = this._dateText_(h, row[h]);
        if (tab === Finbot.HIDDEN.kv && h === 'v' && row[h] instanceof Date) {
          row[h] = this._dateText_('day', row[h]);
        }
        if (row[h] === '') {
          if (h === 'spend_category' || h === 'once_date' || h === 'last_sent' ||
              h === 'item_key' || h === 'brand' || h === 'item_type' || h === 'product' ||
              h === 'biz_category' || h === 'sheet_name' || h === 'used_by') {
            row[h] = null;
          }
        }
      }
    }
    out.push(row);
  }
  if (!this._tabCache) this._tabCache = {};
  this._tabCache[tab] = out;
  if (tab === Finbot.HIDDEN.brands && Finbot.cachePut) {
    try { Finbot.cachePut(Finbot.CACHE.BRANDS, JSON.stringify(out)); } catch (e) {}
  }
  return out;
};

Finbot.Store.prototype._dateText_ = function (field, d) {
  if (!Finbot.DATE_ONLY_FIELDS[field] && !Finbot.DATETIME_FIELDS[field]) return d;
  if (!this._tz) {
    try { this._tz = (this.ss.getSpreadsheetTimeZone && this.ss.getSpreadsheetTimeZone()) || Finbot.TZ; }
    catch (e) { this._tz = Finbot.TZ; }
  }
  var p = Utilities.formatDate(d, this._tz, 'yyyy,MM,dd,HH,mm,ss').split(',');
  var day = p[0] + '-' + p[1] + '-' + p[2];
  return Finbot.DATE_ONLY_FIELDS[field] ? day : day + 'T' + p[3] + ':' + p[4] + ':' + p[5];
};

Finbot.Store.prototype._append_ = function (tab, obj) {
  var headers = Finbot.HEADERS[tab];
  var sh = this._sheet_(tab);
  var vals = headers.map(function (h) {
    var v = obj[h];
    return v === null || v === undefined ? '' : v;
  });
  var r = Math.max(sh.getLastRow(), 1) + 1;
  if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);
  sh.getRange(r, 1, 1, headers.length).setValues([vals]);
  this._invalidate_(tab);
  return r;
};

Finbot.Store.prototype._updateRow_ = function (tab, sheetRow, obj) {
  var headers = Finbot.HEADERS[tab];
  var sh = this._sheet_(tab);
  var cur = sh.getRange(sheetRow, 1, 1, headers.length).getValues()[0];
  var merged = {};
  for (var j = 0; j < headers.length; j++) merged[headers[j]] = cur[j];
  Object.keys(obj).forEach(function (k) {
    if (k === '_row') return;
    merged[k] = obj[k] === null || obj[k] === undefined ? '' : obj[k];
  });
  var vals = headers.map(function (h) { return merged[h] === undefined ? '' : merged[h]; });
  sh.getRange(sheetRow, 1, 1, headers.length).setValues([vals]);
  this._invalidate_(tab);
};

Finbot.Store.prototype._deleteRow_ = function (tab, sheetRow) {
  this._sheet_(tab).deleteRow(sheetRow);
  this._invalidate_(tab);
};

Finbot.Store.prototype._nextId_ = function (tab) {
  var rows = this._readAll_(tab);
  var mx = 0;
  rows.forEach(function (r) { if (r.id && r.id > mx) mx = r.id; });
  return mx + 1;
};

/* ---------- kv ---------- */

Finbot.Store.prototype.getKv = function (k, dflt) {
  var rows = this._readAll_(Finbot.HIDDEN.kv);
  for (var i = 0; i < rows.length; i++) if (String(rows[i].k) === String(k)) return String(rows[i].v);
  return dflt === undefined ? null : dflt;
};

Finbot.Store.prototype.setKv = function (k, v) {
  var tab = Finbot.HIDDEN.kv;
  var rows = this._readAll_(tab);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].k) === String(k)) {
      this._updateRow_(tab, rows[i]._row, { k: k, v: String(v) });
      return;
    }
  }
  this._append_(tab, { k: k, v: String(v) });
};

/* ---------- households / members / invites ---------- */

Finbot.Store.prototype.insertHousehold = function (ownerId, createdAt) {
  var id = this._nextId_(Finbot.HIDDEN.households);
  this._append_(Finbot.HIDDEN.households, { id: id, owner_id: ownerId, created_at: createdAt });
  return id;
};

Finbot.Store.prototype.countHouseholds = function () {
  return this._readAll_(Finbot.HIDDEN.households).length;
};

Finbot.Store.prototype.listHouseholds = function () {
  return this._readAll_(Finbot.HIDDEN.households);
};

Finbot.Store.prototype.insertMember = function (m) {
  this._append_(Finbot.HIDDEN.members, m);
};

Finbot.Store.prototype.getMember = function (userId) {
  var rows = this._readAll_(Finbot.HIDDEN.members);
  for (var i = 0; i < rows.length; i++) if (Number(rows[i].user_id) === Number(userId)) return rows[i];
  return null;
};

Finbot.Store.prototype.updateMember = function (userId, fields) {
  var rows = this._readAll_(Finbot.HIDDEN.members);
  for (var i = 0; i < rows.length; i++) {
    if (Number(rows[i].user_id) === Number(userId)) {
      this._updateRow_(Finbot.HIDDEN.members, rows[i]._row, fields);
      return true;
    }
  }
  return false;
};

Finbot.Store.prototype.listMembers = function (hh) {
  return this._readAll_(Finbot.HIDDEN.members).filter(function (r) {
    return Number(r.household_id) === Number(hh);
  });
};

Finbot.Store.prototype.deleteMember = function (userId, hh) {
  var rows = this._readAll_(Finbot.HIDDEN.members);
  for (var i = 0; i < rows.length; i++) {
    if (Number(rows[i].user_id) === Number(userId) && Number(rows[i].household_id) === Number(hh)) {
      this._deleteRow_(Finbot.HIDDEN.members, rows[i]._row);
      return true;
    }
  }
  return false;
};

Finbot.Store.prototype.insertInvite = function (inv) {
  this._append_(Finbot.HIDDEN.invites, inv);
};

Finbot.Store.prototype.getInvite = function (code) {
  var rows = this._readAll_(Finbot.HIDDEN.invites);
  for (var i = 0; i < rows.length; i++) if (String(rows[i].code) === String(code)) return rows[i];
  return null;
};

Finbot.Store.prototype.updateInvite = function (code, fields) {
  var rows = this._readAll_(Finbot.HIDDEN.invites);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].code) === String(code)) {
      this._updateRow_(Finbot.HIDDEN.invites, rows[i]._row, fields);
      return true;
    }
  }
  return false;
};

Finbot.Store.prototype.listNameAliases = function (hh, role) {
  return this._readAll_(Finbot.HIDDEN.nameAliases).filter(function (r) {
    return Number(r.household_id) === Number(hh) && (!role || r.role === role);
  });
};

Finbot.Store.prototype.deleteNameAlias = function (hh, label) {
  var rows = this._readAll_(Finbot.HIDDEN.nameAliases);
  for (var i = rows.length - 1; i >= 0; i--) {
    if (Number(rows[i].household_id) === Number(hh) && String(rows[i].label) === String(label)) {
      this._deleteRow_(Finbot.HIDDEN.nameAliases, rows[i]._row);
    }
  }
};

Finbot.Store.prototype.reassignImportedTx = function (hh, userId, label) {
  var tab = Finbot.HIDDEN.transactions;
  var rows = this._readAll_(tab);
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (Number(r.household_id) === Number(hh) && Number(r.user_id) === 0 && String(r.author_label) === String(label)) {
      this._updateRow_(tab, r._row, { user_id: userId });
    }
  }
};

/* ---------- transactions + visible Thu/Chi ---------- */

Finbot.Store.prototype.insertTx = function (tx) {
  if (!tx.id) tx.id = this._nextId_(Finbot.HIDDEN.transactions);
  this._append_(Finbot.HIDDEN.transactions, tx);
  this._writeVisibleTx_(tx, 0);
  return tx;
};

Finbot.Store.prototype.updateTx = function (id, fields) {
  var tab = Finbot.HIDDEN.transactions;
  var rows = this._readAll_(tab);
  var found = null;
  for (var i = 0; i < rows.length; i++) {
    if (Number(rows[i].id) === Number(id)) { found = rows[i]; break; }
  }
  if (!found) return null;
  this._updateRow_(tab, found._row, fields);
  var updated = this.getTx(id);
  if (updated && updated.sheet_id != null) this._writeVisibleTx_(updated, Finbot.Schema.rowKey(updated.kind, updated.sheet_id));
  return updated;
};

Finbot.Store.prototype.getTx = function (id) {
  var rows = this._readAll_(Finbot.HIDDEN.transactions);
  for (var i = 0; i < rows.length; i++) if (Number(rows[i].id) === Number(id)) return rows[i];
  return null;
};

Finbot.Store.prototype.deleteTx = function (id) {
  var tab = Finbot.HIDDEN.transactions;
  var rows = this._readAll_(tab);
  var found = null;
  for (var i = 0; i < rows.length; i++) {
    if (Number(rows[i].id) === Number(id)) { found = rows[i]; break; }
  }
  if (!found) return null;
  this._deleteRow_(tab, found._row);
  if (found.sheet_id != null) {
    var key = Finbot.Schema.rowKey(found.kind, found.sheet_id);
    this._deleteVisible_(Finbot.Schema.tabForKind(found.kind), key);
  }
  return found;
};

Finbot.Store.prototype.listTx = function (filter) {
  var rows = this._readAll_(Finbot.HIDDEN.transactions);
  filter = filter || {};
  return rows.filter(function (r) {
    if (filter.household_id != null && Number(r.household_id) !== Number(filter.household_id)) return false;
    if (filter.user_id != null && Number(r.user_id) !== Number(filter.user_id)) return false;
    if (filter.kind && r.kind !== filter.kind) return false;
    if (filter.kinds && filter.kinds.indexOf(r.kind) < 0) return false;
    if (filter.category && r.category !== filter.category) return false;
    if (filter.d1 && r.day < filter.d1) return false;
    if (filter.d2 && r.day > filter.d2) return false;
    if (filter.imported === 0 && Number(r.imported || 0) !== 0) return false;
    if (filter.item_key === '' && r.item_key) return false;
    return true;
  });
};

Finbot.Store.prototype.sumKind = function (hh, kind, d1, d2) {
  var s = 0;
  this.listTx({ household_id: hh, kind: kind, d1: d1, d2: d2 }).forEach(function (r) { s += Number(r.amount); });
  return s;
};

/* ---------- visible target write (never A:F) ---------- */

Finbot.Store.prototype._targetSheet_ = function (t) {
  var sh = this._sheet_(t.sheet);
  if (!sh) throw new Error('tab missing ' + t.sheet);
  return sh;
};

Finbot.Store.prototype._lastDataRow_ = function (sh, t) {
  var n = sh.getLastRow();
  if (n <= t.headerRows) return t.headerRows;
  var a = sh.getRange(t.headerRows + 1, t.col, n - t.headerRows, t.width).getValues();
  for (var i = a.length - 1; i >= 0; i--) {
    for (var j = 0; j < a[i].length; j++) if (!Finbot.blank(a[i][j])) return t.headerRows + i + 1;
  }
  return t.headerRows;
};

Finbot.Store.prototype._findVisible_ = function (tabName, key) {
  var t = Finbot.Schema.TARGETS[tabName];
  var sh = this._targetSheet_(t);
  var k = String(key == null ? '' : key).trim().toLowerCase();
  if (!k) return 0;
  var last = this._lastDataRow_(sh, t);
  if (last <= t.headerRows) return 0;
  var a = sh.getRange(t.headerRows + 1, t.col, last - t.headerRows, 1).getValues();
  for (var i = 0; i < a.length; i++) {
    if (String(a[i][0]).trim().toLowerCase() === k) return t.headerRows + i + 1;
  }
  return 0;
};

Finbot.Store.prototype._toDate_ = function (v) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
    var p = v.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  return v;
};

Finbot.Store.prototype._writeTarget_ = function (tabName, row, key) {
  var t = Finbot.Schema.TARGETS[tabName];
  if (!t) throw new Error('unknown tab ' + tabName);
  if (!row || row.length !== t.width) throw new Error('row must have ' + t.width + ' values');
  var sh = this._targetSheet_(t);
  var vals = row.slice();
  if (t.dateCol !== undefined) vals[t.dateCol] = this._toDate_(vals[t.dateCol]);
  var targetRow = key ? this._findVisible_(tabName, key) : 0;
  var r;
  if (targetRow) r = targetRow;
  else if (t.sheet === Finbot.Schema.PLAN_SHEET) r = this._lastDataRow_(sh, t) + 1;
  else r = sh.getLastRow() + 1;
  if (r > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);
  sh.getRange(r, t.col, 1, t.width).setValues([vals]);
  return r;
};

Finbot.Store.prototype._deleteVisible_ = function (tabName, key) {
  var t = Finbot.Schema.TARGETS[tabName];
  var sh = this._targetSheet_(t);
  var r = this._findVisible_(tabName, key);
  if (!r) return 0;
  if (t.sheet !== Finbot.Schema.PLAN_SHEET) sh.deleteRow(r);
  else sh.getRange(r, t.col, 1, t.width).deleteCells(SpreadsheetApp.Dimension.ROWS);
  return 1;
};

Finbot.Store.prototype._writeVisibleTx_ = function (tx, keyOrZero) {
  var S = Finbot.Schema;
  var lux = Finbot.Parsing.rowIsLuxury(tx);
  var row = S.txRow(tx, tx.author_label || '', lux);
  var key = keyOrZero ? keyOrZero : null;
  this._writeTarget_(S.tabForKind(tx.kind), row, key);
};

Finbot.Store.prototype.appendVisible = function (tab, row, key) {
  return this._writeTarget_(tab, row, null);
};

Finbot.Store.prototype.upsertVisible = function (tab, key, row) {
  return this._writeTarget_(tab, row, key);
};

Finbot.Store.prototype.listVisible = function (tabName) {
  var t = Finbot.Schema.TARGETS[tabName];
  var sh = this._targetSheet_(t);
  var last = this._lastDataRow_(sh, t);
  if (last <= t.headerRows) return [];
  return sh.getRange(t.headerRows + 1, t.col, last - t.headerRows, t.width).getValues();
};

/* ---------- budgets / reminders / brands / seen ---------- */

Finbot.Store.prototype.getBudget = function (hh) {
  var rows = this._readAll_(Finbot.HIDDEN.budgets);
  for (var i = 0; i < rows.length; i++) if (Number(rows[i].household_id) === Number(hh)) return rows[i].amount;
  return null;
};

Finbot.Store.prototype.setBudget = function (hh, amount) {
  var tab = Finbot.HIDDEN.budgets;
  var rows = this._readAll_(tab);
  for (var i = 0; i < rows.length; i++) {
    if (Number(rows[i].household_id) === Number(hh)) {
      this._updateRow_(tab, rows[i]._row, { amount: amount });
      return;
    }
  }
  this._append_(tab, { household_id: hh, amount: amount });
};

Finbot.Store.prototype.clearBudget = function (hh) {
  var tab = Finbot.HIDDEN.budgets;
  var rows = this._readAll_(tab);
  for (var i = rows.length - 1; i >= 0; i--) {
    if (Number(rows[i].household_id) === Number(hh)) this._deleteRow_(tab, rows[i]._row);
  }
};

Finbot.Store.prototype.listCatBudgets = function (hh) {
  return this._readAll_(Finbot.HIDDEN.catBudgets).filter(function (r) {
    return Number(r.household_id) === Number(hh);
  }).sort(function (a, b) { return String(a.category).localeCompare(b.category); });
};

Finbot.Store.prototype.setCatBudget = function (hh, cat, amount) {
  var tab = Finbot.HIDDEN.catBudgets;
  var rows = this._readAll_(tab);
  for (var i = 0; i < rows.length; i++) {
    if (Number(rows[i].household_id) === Number(hh) && rows[i].category === cat) {
      this._updateRow_(tab, rows[i]._row, { amount: amount });
      return;
    }
  }
  this._append_(tab, { household_id: hh, category: cat, amount: amount });
};

Finbot.Store.prototype.clearCatBudget = function (hh, cat) {
  var tab = Finbot.HIDDEN.catBudgets;
  var rows = this._readAll_(tab);
  for (var i = rows.length - 1; i >= 0; i--) {
    if (Number(rows[i].household_id) === Number(hh) && rows[i].category === cat) this._deleteRow_(tab, rows[i]._row);
  }
};

Finbot.Store.prototype.insertReminder = function (rem) {
  if (!rem.id) rem.id = this._nextId_(Finbot.HIDDEN.reminders);
  if (rem.active === undefined) rem.active = 1;
  this._append_(Finbot.HIDDEN.reminders, rem);
  return rem;
};

Finbot.Store.prototype.getReminder = function (id) {
  var rows = this._readAll_(Finbot.HIDDEN.reminders);
  for (var i = 0; i < rows.length; i++) if (Number(rows[i].id) === Number(id)) return rows[i];
  return null;
};

Finbot.Store.prototype.updateReminder = function (id, fields) {
  var tab = Finbot.HIDDEN.reminders;
  var rows = this._readAll_(tab);
  for (var i = 0; i < rows.length; i++) {
    if (Number(rows[i].id) === Number(id)) {
      this._updateRow_(tab, rows[i]._row, fields);
      return this.getReminder(id);
    }
  }
  return null;
};

Finbot.Store.prototype.listReminders = function (filter) {
  var rows = this._readAll_(Finbot.HIDDEN.reminders);
  filter = filter || {};
  return rows.filter(function (r) {
    if (filter.household_id != null && Number(r.household_id) !== Number(filter.household_id)) return false;
    if (filter.active != null && Number(r.active) !== Number(filter.active)) return false;
    return true;
  });
};

Finbot.Store.prototype.listBrandAliases = function () {
  return this._readAll_(Finbot.HIDDEN.brands);
};

Finbot.Store.prototype.appendBrandAliases = function (rows) {
  if (!rows || !rows.length) return 0;
  var tab = Finbot.HIDDEN.brands;
  var headers = Finbot.HEADERS[tab];
  var sh = this._sheet_(tab);
  if (!sh) sh = this._createSheet_(tab);
  var start = Math.max(sh.getLastRow(), 1) + 1;
  var vals = rows.map(function (obj) {
    return headers.map(function (h) {
      var v = obj[h];
      return v === null || v === undefined ? '' : v;
    });
  });
  if (start + vals.length - 1 > sh.getMaxRows()) {
    sh.insertRowsAfter(sh.getMaxRows(), Math.max(100, vals.length));
  }
  sh.getRange(start, 1, vals.length, headers.length).setValues(vals);
  this._invalidate_(tab);
  return vals.length;
};

Finbot.Store.prototype.upsertBrandAlias = function (aliasNorm, row, ignoreIfExists) {
  var tab = Finbot.HIDDEN.brands;
  var rows = this._readAll_(tab);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].alias_norm === aliasNorm) {
      if (ignoreIfExists) return false;
      this._updateRow_(tab, rows[i]._row, row);
      return true;
    }
  }
  this._append_(tab, row);
  return true;
};

Finbot.Store.prototype.deleteBrandAlias = function (aliasNorm) {
  var tab = Finbot.HIDDEN.brands;
  var rows = this._readAll_(tab);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].alias_norm === aliasNorm) {
      this._deleteRow_(tab, rows[i]._row);
      return true;
    }
  }
  return false;
};

Finbot.Store.prototype.hasSeen = function (updateId) {
  var id = String(updateId);
  var rows = this._readAll_(Finbot.HIDDEN.seen);
  for (var i = 0; i < rows.length; i++) if (String(rows[i].update_id) === id) return true;
  return false;
};

Finbot.Store.prototype.markSeen = function (updateId) {
  if (this.hasSeen(updateId)) return;
  this._append_(Finbot.HIDDEN.seen, { update_id: String(updateId), seen_at: Finbot.nowLocal().ts() });
};

/** Rewrite a hidden log tab in a single setValues() call, keeping only rows with dateField >= cutoff. */
Finbot.Store.prototype.pruneTabByDate = function (tab, dateField, keepDays) {
  keepDays = keepDays || 30;
  var sh = this._sheet_(tab);
  if (!sh) return 0;
  var last = sh.getLastRow();
  if (last <= 1) return 0;
  var rows = this._readAll_(tab);
  if (!rows.length) return 0;
  var cut = Finbot.nowLocal().add({ days: -keepDays }).ts();
  var keep = rows.filter(function (r) { return String(r[dateField] || '') >= cut; });
  var removed = rows.length - keep.length;
  if (!removed) return 0;
  var headers = Finbot.HEADERS[tab];
  var oldCount = last - 1;
  var out = keep.map(function (obj) {
    return headers.map(function (h) {
      var v = obj[h];
      return v === null || v === undefined ? '' : v;
    });
  });
  var emptyRow = headers.map(function () { return ''; });
  while (out.length < oldCount) out.push(emptyRow.slice());
  sh.getRange(2, 1, oldCount, headers.length).setValues(out);
  this._invalidate_(tab);
  return removed;
};

Finbot.Store.prototype.pruneSeen = function (keepDays) {
  return this.pruneTabByDate(Finbot.HIDDEN.seen, 'seen_at', keepDays || 30);
};

Finbot.Store.prototype.pruneLogs = function (keepDays) {
  keepDays = keepDays || 30;
  var n = 0;
  n += this.pruneTabByDate(Finbot.HIDDEN.seen, 'seen_at', keepDays);
  n += this.pruneTabByDate(Finbot.HIDDEN.perf, 'ts', keepDays);
  n += this.pruneTabByDate(Finbot.HIDDEN.notifyLog, 'ts', keepDays);
  return n;
};


/** One-row append to hidden _perf. Lazy-creates the tab. Failures are swallowed. */
Finbot.Store.prototype.recordPerf = function (obj) {
  try {
    var tab = Finbot.HIDDEN.perf;
    var sh = this._sheet_(tab);
    if (!sh) {
      sh = this._createSheet_(tab);
      try { if (sh.hideSheet) sh.hideSheet(); } catch (e0) {}
      var headers = Finbot.HEADERS[tab];
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    this._append_(tab, obj);
  } catch (err) {}
};

/** One-row append to hidden _notify_log (one row per notification sent). Lazy-creates the tab. Failures are swallowed. */
Finbot.Store.prototype.recordNotify = function (obj) {
  try {
    var tab = Finbot.HIDDEN.notifyLog;
    var sh = this._sheet_(tab);
    if (!sh) {
      sh = this._createSheet_(tab);
      try { if (sh.hideSheet) sh.hideSheet(); } catch (e0) {}
      var headers = Finbot.HEADERS[tab];
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    this._append_(tab, obj);
  } catch (err) {}
};

/** Highest numeric id already used on the visible Thu/Chi (or reminder) ledger for an id space. */
Finbot.Store.prototype.maxLedgerId = function (space) {
  Finbot._ledgerScanCount = (Finbot._ledgerScanCount || 0) + 1;
  var S = Finbot.Schema;
  var max = 0;
  function scan(tabName, prefix) {
    var t = S.TARGETS[tabName];
    if (!t) return;
    var sh = this._sheet_(t.sheet);
    if (!sh) return;
    var last = sh.getLastRow();
    if (last <= t.headerRows) return;
    var a = sh.getRange(t.headerRows + 1, t.col, last - t.headerRows, 1).getValues();
    var re = new RegExp('^' + prefix + '-(\\d+)$', 'i');
    for (var i = 0; i < a.length; i++) {
      var m = String(a[i][0] || '').trim().match(re);
      if (m) {
        var n = parseInt(m[1], 10);
        if (n > max) max = n;
      }
    }
  }
  if (space === S.SPACE_REMINDER) scan.call(this, S.TAB_REMINDER, S.SPACE_REMINDER);
  else if (space === S.SPACE_BIZ) {
    scan.call(this, S.TAB_INCOME, S.SPACE_BIZ);
    scan.call(this, S.TAB_EXPENSE, S.SPACE_BIZ);
  } else {
    scan.call(this, S.TAB_INCOME, S.SPACE_HOME);
    scan.call(this, S.TAB_EXPENSE, S.SPACE_HOME);
  }
  return max;
};
