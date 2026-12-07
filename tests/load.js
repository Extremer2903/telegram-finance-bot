'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createGasMocks } = require('./mock-gas');

const SRC = path.join(__dirname, '..', 'src');

function srcFiles() {
  return fs.readdirSync(SRC).filter((f) => f.endsWith('.gs') || f.endsWith('.js')).sort()
    .map((f) => path.join(SRC, f));
}

function loadFinbot(options) {
  const mocks = createGasMocks(options);
  const sandbox = {
    console: mocks.console,
    Date, Math, JSON, RegExp, String, Number, Array, Object, Boolean,
    parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
    Error, TypeError, RangeError, SyntaxError, URIError,
    encodeURIComponent, decodeURIComponent, encodeURI, decodeURI,
    Map, Set, WeakMap, WeakSet, Promise, Symbol, Intl, Buffer,
    setTimeout, clearTimeout,
    SpreadsheetApp: mocks.SpreadsheetApp,
    PropertiesService: mocks.PropertiesService,
    CacheService: mocks.CacheService,
    LockService: mocks.LockService,
    UrlFetchApp: mocks.UrlFetchApp,
    ContentService: mocks.ContentService,
    HtmlService: mocks.HtmlService,
    Utilities: mocks.Utilities,
    ScriptApp: mocks.ScriptApp,
    Logger: mocks.Logger
  };
  const ctx = vm.createContext(sandbox);
  for (const file of srcFiles()) {
    const code = fs.readFileSync(file, 'utf8');
    vm.runInContext(code, ctx, { filename: file });
  }
  return { ctx, mocks, Finbot: ctx.Finbot, doPost: ctx.doPost, doGet: ctx.doGet, tickReminders: ctx.tickReminders };
}

module.exports = { loadFinbot, srcFiles };
