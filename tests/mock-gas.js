'use strict';

function blank(v) {
  return v === '' || v === null || v === undefined;
}

/**
 * Real Sheets setValues() parses ISO-looking strings like a typed entry: "2026-11-15" and
 * "2026-11-15T12:00:00" come back from getValues() as Date objects (sheet time zone, here
 * Asia/Ho_Chi_Minh). Emulate that so code cannot rely on getting its strings back.
 */
function sheetsAutoParse(v) {
  if (typeof v !== 'string') return v;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}):(\d{2}))?$/.exec(v);
  if (!m) return v;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) - 7 * 3600000);
}

function cellKey(r, c) {
  return r + ',' + c;
}

function emptyStats() {
  return {
    openById: 0,
    getActive: 0,
    getSheetByName: 0,
    getLastRow: 0,
    getRange: 0,
    getValues: 0,
    setValues: 0,
    insertSheet: 0,
    deleteRow: 0,
    insertRowsAfter: 0,
    hideSheet: 0,
    getProperty: 0,
    setProperty: 0,
    cacheGet: 0,
    cachePut: 0,
    waitLock: 0,
    fetch: 0
  };
}

function serviceTotal(s) {
  return (s.openById || 0) + (s.getActive || 0) + (s.getSheetByName || 0) +
    (s.getLastRow || 0) + (s.getValues || 0) + (s.setValues || 0) +
    (s.insertSheet || 0) + (s.deleteRow || 0) + (s.insertRowsAfter || 0);
}

/** Typical Apps Script service-call costs used only for estimates, not measurements. */
function estimateMs(s) {
  return (s.openById || 0) * 750 +
    (s.getActive || 0) * 200 +
    (s.getSheetByName || 0) * 80 +
    (s.getLastRow || 0) * 80 +
    (s.getValues || 0) * 150 +
    (s.setValues || 0) * 150 +
    (s.insertSheet || 0) * 200 +
    (s.deleteRow || 0) * 200 +
    (s.insertRowsAfter || 0) * 150 +
    (s.fetch || 0) * 200;
}

function inc(stats, key) {
  if (stats) stats[key] = (stats[key] || 0) + 1;
}

class MockRange {
  constructor(sheet, r, c, nr, nc) {
    this.sheet = sheet;
    this.r = r;
    this.c = c;
    this.nr = nr;
    this.nc = nc;
  }
  _stats() { return this.sheet._stats; }
  getValues() {
    inc(this._stats(), 'getValues');
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) {
        const v = this.sheet.cells[cellKey(this.r + i, this.c + j)];
        row.push(v === undefined ? '' : v);
      }
      out.push(row);
    }
    return out;
  }
  setValues(vals) {
    inc(this._stats(), 'setValues');
    if (!vals || vals.length !== this.nr) throw new Error('setValues row count');
    for (let i = 0; i < this.nr; i++) {
      if (vals[i].length !== this.nc) throw new Error('setValues col count');
      for (let j = 0; j < this.nc; j++) {
        const v = sheetsAutoParse(vals[i][j]);
        if (blank(v)) delete this.sheet.cells[cellKey(this.r + i, this.c + j)];
        else this.sheet.cells[cellKey(this.r + i, this.c + j)] = v;
      }
    }
    return this;
  }
  getValue() {
    return this.getValues()[0][0];
  }
  setValue(v) {
    this.setValues([[v]]);
    return this;
  }
  deleteCells(dimension) {
    if (dimension !== 'ROWS') throw new Error('only ROWS deleteCells mocked');
    const r0 = this.r;
    const c0 = this.c;
    const c1 = this.c + this.nc - 1;
    const last = this.sheet._computeLastRow();
    for (let r = r0; r <= last; r++) {
      for (let c = c0; c <= c1; c++) {
        const src = this.sheet.cells[cellKey(r + 1, c)];
        if (src === undefined) delete this.sheet.cells[cellKey(r, c)];
        else this.sheet.cells[cellKey(r, c)] = src;
      }
    }
    return this;
  }
}

class MockSheet {
  constructor(name, stats) {
    this.name = name;
    this.cells = {};
    this._maxRows = 1000;
    this._hidden = false;
    this._stats = stats || null;
  }
  getName() { return this.name; }
  getMaxRows() { return this._maxRows; }
  _computeLastRow() {
    let max = 0;
    for (const k of Object.keys(this.cells)) {
      const r = Number(k.split(',')[0]);
      if (!blank(this.cells[k]) && r > max) max = r;
    }
    return max;
  }
  getLastRow() {
    inc(this._stats, 'getLastRow');
    return this._computeLastRow();
  }
  getRange(r, c, nr, nc) {
    inc(this._stats, 'getRange');
    return new MockRange(this, r, c, nr || 1, nc || 1);
  }
  insertRowsAfter(after, n) {
    inc(this._stats, 'insertRowsAfter');
    const last = this._computeLastRow();
    for (let r = last; r > after; r--) {
      for (const k of Object.keys(this.cells)) {
        const [rr, cc] = k.split(',').map(Number);
        if (rr === r) {
          this.cells[cellKey(rr + n, cc)] = this.cells[k];
          delete this.cells[k];
        }
      }
    }
    this._maxRows += n;
  }
  deleteRow(r) {
    inc(this._stats, 'deleteRow');
    const snapshot = {};
    for (const k of Object.keys(this.cells)) snapshot[k] = this.cells[k];
    this.cells = {};
    for (const k of Object.keys(snapshot)) {
      const [rr, cc] = k.split(',').map(Number);
      if (rr < r) this.cells[k] = snapshot[k];
      else if (rr > r) this.cells[cellKey(rr - 1, cc)] = snapshot[k];
    }
  }
  hideSheet() { inc(this._stats, 'hideSheet'); this._hidden = true; }
  showSheet() { this._hidden = false; }
  isHidden() { return this._hidden; }
}

class MockSpreadsheet {
  constructor(id, stats) {
    this.id = id || 'test-spreadsheet';
    this.sheets = [];
    this._stats = stats || null;
  }
  getId() { return this.id; }
  getSheetByName(name) {
    inc(this._stats, 'getSheetByName');
    return this.sheets.find((s) => s.name === name) || null;
  }
  insertSheet(name) {
    inc(this._stats, 'insertSheet');
    if (this.getSheetByName(name)) throw new Error('sheet exists ' + name);
    const sh = new MockSheet(name, this._stats);
    this.sheets.push(sh);
    return sh;
  }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(sheet) {
    this.sheets = this.sheets.filter((s) => s !== sheet && s.name !== (sheet.name || sheet));
  }
}

function createGasMocks(options) {
  options = options || {};
  const stats = options.stats || emptyStats();
  const ss = options.spreadsheet || new MockSpreadsheet('test-spreadsheet', stats);
  if (!ss._stats) ss._stats = stats;
  ss.sheets.forEach((sh) => { if (!sh._stats) sh._stats = stats; });
  const properties = Object.assign({
    TELEGRAM_TOKEN: 'test-token-not-real',
    WEBHOOK_SECRET: 'test-webhook-secret',
    BOT_USERNAME: 'ExampleFinanceBot'
  }, options.properties || {});
  const cache = new Map();
  const fetches = [];
  let lockHeld = false;

  const SpreadsheetApp = {
    Dimension: { ROWS: 'ROWS', COLUMNS: 'COLUMNS' },
    getActive() { inc(stats, 'getActive'); return ss; },
    openById(id) {
      inc(stats, 'openById');
      if (ss.id === id) return ss;
      throw new Error('unknown spreadsheet');
    }
  };

  const PropertiesService = {
    getScriptProperties() {
      return {
        getProperty(k) {
          inc(stats, 'getProperty');
          return Object.prototype.hasOwnProperty.call(properties, k) ? properties[k] : null;
        },
        setProperty(k, v) { inc(stats, 'setProperty'); properties[k] = String(v); },
        getProperties() { inc(stats, 'getProperty'); return Object.assign({}, properties); },
        deleteProperty(k) { delete properties[k]; }
      };
    }
  };

  const CacheService = {
    getScriptCache() {
      return {
        get(k) { inc(stats, 'cacheGet'); return cache.has(k) ? cache.get(k) : null; },
        put(k, v) { inc(stats, 'cachePut'); cache.set(k, String(v)); },
        remove(k) { cache.delete(k); },
        getAll(keys) {
          const o = {};
          (keys || []).forEach((k) => { inc(stats, 'cacheGet'); if (cache.has(k)) o[k] = cache.get(k); });
          return o;
        },
        putAll(obj) { Object.keys(obj || {}).forEach((k) => { inc(stats, 'cachePut'); cache.set(k, String(obj[k])); }); }
      };
    }
  };

  const LockService = {
    getScriptLock() {
      return {
        waitLock(ms) {
          inc(stats, 'waitLock');
          if (lockHeld) {
            const err = new Error('Could not obtain lock');
            err.name = 'LockError';
            throw err;
          }
          lockHeld = true;
        },
        tryLock() {
          if (lockHeld) return false;
          lockHeld = true;
          return true;
        },
        releaseLock() { lockHeld = false; },
        hasLock() { return lockHeld; }
      };
    },
    _isHeld() { return lockHeld; },
    _forceHold(v) { lockHeld = !!v; }
  };

  const UrlFetchApp = {
    fetch(url, opts) {
      inc(stats, 'fetch');
      const rec = { url: String(url), options: opts || {} };
      fetches.push(rec);
      // A handler may return a string/object body, or { _status, _body, _bytes } for full control.
      let out = (options.fetchHandler && options.fetchHandler(rec)) || JSON.stringify({ ok: true, result: {} });
      if (!(out && typeof out === 'object' && ('_status' in out || '_bytes' in out))) out = { _status: 200, _body: out };
      const body = out._body === undefined ? '' : out._body;
      return {
        getContentText() { return typeof body === 'string' ? body : JSON.stringify(body); },
        getResponseCode() { return out._status || 200; },
        getContent() { return out._bytes || []; }
      };
    },
    _calls: fetches
  };

  const ContentService = {
    MimeType: { JSON: 'application/json', TEXT: 'text/plain' },
    createTextOutput(text) {
      return {
        content: String(text),
        mime: 'text/plain',
        setMimeType(m) { this.mime = m; return this; }
      };
    }
  };

  const HtmlService = {
    createHtmlOutput(text) {
      return {
        content: String(text == null ? '' : text),
        mime: 'text/html',
        setTitle() { return this; }
      };
    }
  };

  const Utilities = {
    formatDate(date, tz, format) {
      const ms = date instanceof Date ? date.getTime() : Number(date);
      const vn = new Date(ms + 7 * 3600000);
      const map = {
        yyyy: String(vn.getUTCFullYear()),
        MM: String(vn.getUTCMonth() + 1).padStart(2, '0'),
        dd: String(vn.getUTCDate()).padStart(2, '0'),
        HH: String(vn.getUTCHours()).padStart(2, '0'),
        mm: String(vn.getUTCMinutes()).padStart(2, '0'),
        ss: String(vn.getUTCSeconds()).padStart(2, '0')
      };
      let out = format;
      Object.keys(map).forEach((k) => { out = out.replace(k, map[k]); });
      return out;
    },
    getUuid() { return '00000000-0000-4000-8000-000000000000'; },
    base64Encode(bytes) { return Buffer.from(bytes).toString('base64'); }
  };

  const triggers = [];
  const ScriptApp = {
    getProjectTriggers() { return triggers.slice(); },
    deleteTrigger(t) {
      const i = triggers.indexOf(t);
      if (i >= 0) triggers.splice(i, 1);
    },
    newTrigger(name) {
      const rec = { handler: name, interval: null };
      const api = {
        timeBased() {
          return {
            everyMinutes(n) { rec.interval = n + 'm'; return this; },
            create() { triggers.push({ getHandlerFunction() { return rec.handler; }, _rec: rec }); return rec; }
          };
        }
      };
      return api;
    },
    _triggers: triggers
  };

  const Logger = { _logs: [], log(s) { this._logs.push(String(s)); } };

  return {
    ss,
    properties,
    cache,
    fetches,
    stats,
    resetStats() {
      Object.keys(stats).forEach((k) => { stats[k] = 0; });
    },
    LockService,
    SpreadsheetApp,
    PropertiesService,
    CacheService,
    UrlFetchApp,
    ContentService,
    HtmlService,
    Utilities,
    ScriptApp,
    Logger,
    console
  };
}

module.exports = { createGasMocks, MockSpreadsheet, MockSheet, emptyStats, serviceTotal, estimateMs };
