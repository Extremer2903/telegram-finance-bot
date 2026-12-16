/**
 * Shared helpers for Finbot Apps Script port.
 * Top-level shared state uses `var` (Apps Script file-scoped let/const).
 */
var Finbot = Finbot || {};

Finbot.TZ = 'Asia/Ho_Chi_Minh';
Finbot.REMINDER_HOUR = 8;
Finbot.INVITE_TTL_HOURS = 24;
Finbot.MAX_AMOUNT = 1000000000000;
Finbot.SHEET_ID_FLOOR = 1000;
Finbot.INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Per-user honorifics. The bot always calls itself "em"; it calls An "anh",
 * Lan "chị", anyone else "bạn". Override/extend with Script Property
 * HONORIFICS = JSON {"<telegram user_id>": "anh"|"chị"|...}.
 * Reply templates use tokens {{u}}/{{U}} (user, lower/Capitalised) and {{e}}/{{E}} (bot self).
 */
Finbot.HONORIFICS = { '1000000001': 'anh', '1000000002': 'chị' };
Finbot.BOT_SELF = 'em';
Finbot.DEFAULT_YOU = 'bạn';
Finbot._honorCache = null;

Finbot.honorifics = function () {
  if (Finbot._honorCache) return Finbot._honorCache;
  var map = {};
  Object.keys(Finbot.HONORIFICS).forEach(function (k) { map[k] = Finbot.HONORIFICS[k]; });
  try {
    if (typeof PropertiesService !== 'undefined') {
      var raw = PropertiesService.getScriptProperties().getProperty('HONORIFICS');
      if (raw) {
        var extra = JSON.parse(raw);
        Object.keys(extra || {}).forEach(function (k) {
          if (extra[k]) map[String(k)] = String(extra[k]).trim().toLowerCase();
        });
      }
    }
  } catch (e) {}
  Finbot._honorCache = map;
  return map;
};

Finbot.honorFor = function (userId) {
  var you = Finbot.honorifics()[String(userId)] || Finbot.DEFAULT_YOU;
  return { you: you, self: Finbot.BOT_SELF };
};

Finbot.capFirst = function (w) {
  w = String(w || '');
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : w;
};

/** Fill {{u}} {{U}} {{e}} {{E}} pronoun tokens for the reader `userId`. */
Finbot.personalize = function (text, userId) {
  if (text === null || text === undefined) return text;
  var h = Finbot.honorFor(userId);
  return String(text)
    .replace(/\{\{u\}\}/g, h.you).replace(/\{\{U\}\}/g, Finbot.capFirst(h.you))
    .replace(/\{\{e\}\}/g, h.self).replace(/\{\{E\}\}/g, Finbot.capFirst(h.self));
};

Finbot.personalizeAll = function (list, userId) {
  return (list || []).map(function (t) { return Finbot.personalize(t, userId); });
};

Finbot.escapeHtml = function (s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
};

Finbot.escapeRe = function (s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

Finbot.pad2 = function (n) {
  n = Number(n);
  return (n < 10 ? '0' : '') + n;
};

/** Civil datetime in Asia/Ho_Chi_Minh, stored as UTC components so tests are TZ-independent. */
Finbot.TzDate = function (y, m, d, h, min, s) {
  this.y = Number(y);
  this.m = Number(m); // 1-based
  this.d = Number(d);
  this.h = Number(h || 0);
  this.min = Number(min || 0);
  this.s = Number(s || 0);
};

Finbot.TzDate.fromUtcMs = function (ms) {
  var dt = new Date(ms);
  return new Finbot.TzDate(
    dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(),
    dt.getUTCHours(), dt.getUTCMinutes(), dt.getUTCSeconds()
  );
};

Finbot.TzDate.prototype.toUtcMs = function () {
  return Date.UTC(this.y, this.m - 1, this.d, this.h, this.min, this.s);
};

Finbot.TzDate.prototype.clone = function () {
  return new Finbot.TzDate(this.y, this.m, this.d, this.h, this.min, this.s);
};

Finbot.TzDate.prototype.date = function () {
  return new Finbot.TzDate(this.y, this.m, this.d, 0, 0, 0);
};

Finbot.TzDate.prototype.isoDate = function () {
  return this.y + '-' + Finbot.pad2(this.m) + '-' + Finbot.pad2(this.d);
};

Finbot.TzDate.prototype.isoTime = function () {
  return Finbot.pad2(this.h) + ':' + Finbot.pad2(this.min) + ':' + Finbot.pad2(this.s);
};

Finbot.TzDate.prototype.ts = function () {
  return this.isoDate() + 'T' + this.isoTime();
};

Finbot.TzDate.prototype.iso = function () {
  return this.ts() + '+07:00';
};

Finbot.TzDate.prototype.add = function (spec) {
  var ms = this.toUtcMs();
  ms += (spec.days || 0) * 86400000;
  ms += (spec.hours || 0) * 3600000;
  ms += (spec.minutes || 0) * 60000;
  ms += (spec.seconds || 0) * 1000;
  if (spec.months) {
    var t = Finbot.TzDate.fromUtcMs(ms);
    var m0 = t.m - 1 + spec.months;
    var y = t.y + Math.floor(m0 / 12);
    var m = ((m0 % 12) + 12) % 12;
    var last = Finbot.monthRange(y, m + 1);
    var d = Math.min(t.d, last);
    return new Finbot.TzDate(y, m + 1, d, t.h, t.min, t.s);
  }
  return Finbot.TzDate.fromUtcMs(ms);
};

Finbot.TzDate.prototype.cmp = function (other) {
  return this.toUtcMs() - other.toUtcMs();
};

/** 0 = Sunday, 1 = Monday, ..., 6 = Saturday. */
Finbot.TzDate.prototype.dayOfWeek = function () {
  return new Date(Date.UTC(this.y, this.m - 1, this.d)).getUTCDay();
};

Object.defineProperty(Finbot.TzDate.prototype, 'hour', {
  get: function () { return this.h; }
});

Finbot.monthRange = function (y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

Finbot.monthBounds = function (d) {
  var first = new Finbot.TzDate(d.y, d.m, 1);
  var last = new Finbot.TzDate(d.y, d.m, Finbot.monthRange(d.y, d.m));
  return [first, last];
};

Finbot.parseIsoDate = function (s) {
  var p = String(s).slice(0, 10).split('-');
  return new Finbot.TzDate(+p[0], +p[1], +p[2]);
};

Finbot.parseIsoDateTime = function (s) {
  var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/);
  if (m) return new Finbot.TzDate(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6]);
  return Finbot.parseIsoDate(s);
};

Finbot.fmtDM = function (d) {
  return Finbot.pad2(d.d) + '/' + Finbot.pad2(d.m);
};

Finbot.fmtDMY = function (d) {
  return Finbot.pad2(d.d) + '/' + Finbot.pad2(d.m) + '/' + d.y;
};

Finbot.fmtMY = function (d) {
  return Finbot.pad2(d.m) + '/' + d.y;
};

/** Current time in Asia/Ho_Chi_Minh. Overridable via Finbot._clock. */
Finbot.nowLocal = function () {
  if (typeof Finbot._clock === 'function') return Finbot._clock();
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    var parts = Utilities.formatDate(new Date(), Finbot.TZ, 'yyyy,MM,dd,HH,mm,ss').split(',');
    return new Finbot.TzDate(+parts[0], +parts[1], +parts[2], +parts[3], +parts[4], +parts[5]);
  }
  // Fallback: shift from UTC by +7 (no DST in Vietnam).
  return Finbot.TzDate.fromUtcMs(Date.now() + 7 * 3600000);
};

Finbot.pct = function (a, b) {
  return !b ? 0 : (a * 100.0) / b;
};

Finbot.fmtPct = function (a, b) {
  return String(Math.round(Finbot.pct(a, b)));
};

Finbot.stripChars = function (s, chars) {
  s = String(s);
  var i = 0, j = s.length - 1;
  while (i <= j && chars.indexOf(s.charAt(i)) !== -1) i++;
  while (j >= i && chars.indexOf(s.charAt(j)) !== -1) j--;
  return s.slice(i, j + 1);
};

Finbot.randomCode = function (n) {
  var a = Finbot.INVITE_ALPHABET, out = '';
  for (var i = 0; i < n; i++) out += a.charAt(Math.floor(Math.random() * a.length));
  return out;
};

Finbot.daysBetween = function (d1Iso, d2Iso) {
  if (!d1Iso || !d2Iso) return 0;
  var a = Finbot.parseIsoDate(d1Iso).toUtcMs();
  var b = Finbot.parseIsoDate(d2Iso).toUtcMs();
  return Math.round((b - a) / 86400000);
};

Finbot.blank = function (v) {
  return v === '' || v === null || v === undefined;
};

Finbot.CACHE = {
  SCHEMA: 'finbot_schema_ok_v2',
  BRANDS: 'finbot_brands_v1',
  TTL: 21600
};

Finbot.cacheGet = function (key) {
  if (typeof CacheService === 'undefined') return null;
  try { return CacheService.getScriptCache().get(key); } catch (e) { return null; }
};

Finbot.cachePut = function (key, val, ttl) {
  if (typeof CacheService === 'undefined') return;
  try { CacheService.getScriptCache().put(key, val, ttl || Finbot.CACHE.TTL); } catch (e) {}
};

Finbot.cacheRemove = function (key) {
  if (typeof CacheService === 'undefined') return;
  try { CacheService.getScriptCache().remove(key); } catch (e) {}
};
