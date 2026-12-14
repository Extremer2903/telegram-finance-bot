/**
 * Chấm điểm món lớn sau 30 ngày (/danhgia) (An, 13/12/2026).
 * Loads after 00..07: it extends Finbot objects defined there, and wraps
 * FinanceApp.handleDraftAction and Webhook.tickReminders instead of editing them.
 * To switch the feature off, leave this file out of the build and deploy.
 *
 * - 30 days after a big personal purchase, the bot asks ONLY the member who entered it, in that
 *   member's own private chat, "đáng tiền không, 1 đến 5" (buttons 1-5, Bỏ qua). Nobody else can answer.
 * - /danhgia [năm]: which kinds of spending are regretted most, by category and by member.
 * - /danhgia muc 2tr: change what counts as a big purchase (kv rate_min:<household>).
 * Data: hidden tab _ratings, created on first use.
 */
Finbot.HIDDEN.ratings = '_ratings';
Finbot.HEADERS[Finbot.HIDDEN.ratings] = [
  'tx_sheet_id', 'household_id', 'user_id', 'category', 'amount', 'day', 'asked_at', 'score', 'rated_at'
];
Finbot.INT_FIELDS.tx_sheet_id = 1;
Finbot.INT_FIELDS.score = 1;
Finbot.DATETIME_FIELDS.asked_at = 1;
Finbot.DATETIME_FIELDS.rated_at = 1;

/* ---------- ratings (chấm điểm món lớn sau 30 ngày) ---------- */

/** The _ratings tab is created on first use, so the cached schema check needs no reset. */
Finbot.Store.prototype._ratingsSheet_ = function () {
  var name = Finbot.HIDDEN.ratings;
  var sh = this.ss.getSheetByName(name);
  if (!sh) {
    sh = this._createSheet_(name);
    try { if (sh.hideSheet) sh.hideSheet(); } catch (e) {}
    var headers = Finbot.HEADERS[name];
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  if (!this._sheetCache) this._sheetCache = {};
  this._sheetCache[name] = sh;
  this._invalidate_(name);
  return sh;
};

Finbot.Store.prototype.listRatings = function (filter) {
  var rows = this._readAll_(Finbot.HIDDEN.ratings);
  filter = filter || {};
  return rows.filter(function (r) {
    if (filter.household_id != null && Number(r.household_id) !== Number(filter.household_id)) return false;
    if (filter.user_id != null && Number(r.user_id) !== Number(filter.user_id)) return false;
    if (filter.tx_sheet_id != null && Number(r.tx_sheet_id) !== Number(filter.tx_sheet_id)) return false;
    return true;
  });
};

Finbot.Store.prototype.insertRating = function (obj) {
  if (!this._sheet_(Finbot.HIDDEN.ratings)) this._ratingsSheet_();
  this._append_(Finbot.HIDDEN.ratings, obj);
  return obj;
};

Finbot.Store.prototype.updateRating = function (row, fields) {
  this._updateRow_(Finbot.HIDDEN.ratings, row._row, fields);
};

/**
 * Chấm điểm món lớn sau 30 ngày (An, 13/12/2026): 30 days after a big personal purchase the bot
 * asks ONLY the member who entered it, in that member's private chat, "đáng tiền không, 1 đến 5".
 * Only that member can answer (the book is shared by the family). /danhgia shows which kinds of
 * spending are regretted most. Big = expense from rate_min:<household> (default 1.000.000đ,
 * the owner's own line for luxury shopping), not savings, debt repayment or bills, entered from 1/12/2026.
 */
Finbot.RATE_DAYS = 30;
Finbot.RATE_MIN_DEFAULT = 1000000;
Finbot.RATE_SINCE = '2026-12-01';
Finbot.RATE_SKIP_CATS = ['tiet_kiem', 'tra_no', 'hoa_don'];
Finbot.RATE_LAST_HOUR = 21;
Finbot.RATE_REGRET = 2;

Finbot.FinanceApp.prototype.rateMin = function (hh) {
  var v = parseInt(this.store.getKv('rate_min:' + hh, ''), 10);
  return v > 0 ? v : Finbot.RATE_MIN_DEFAULT;
};

/** A personal expense the entering member should be asked about. */
Finbot.FinanceApp.prototype.isRateCandidate = function (r, min) {
  if (!r || r.kind !== 'expense') return false;
  if (Number(r.imported || 0) !== 0 || !(Number(r.user_id) > 0)) return false;
  if (r.sheet_id === null || r.sheet_id === undefined || r.sheet_id === '') return false;
  if (Finbot.RATE_SKIP_CATS.indexOf(r.category) >= 0) return false;
  if (String(r.day) < Finbot.RATE_SINCE) return false;
  return Number(r.amount) >= min;
};

Finbot.FinanceApp.prototype.rateDueDay = function (r) {
  return Finbot.parseIsoDate(r.day).add({ days: Finbot.RATE_DAYS }).isoDate();
};

Finbot.FinanceApp.prototype._rateTryKey = function (hh, sid, day) {
  return 'rate_try:' + hh + ':' + sid + ':' + day;
};

Finbot.FinanceApp.prototype.ratingKeyboard = function (sid) {
  var row = [];
  for (var i = 1; i <= 5; i++) row.push({ text: String(i), callback_data: 'r:' + i + ':' + sid });
  return { inline_keyboard: [row, [{ text: 'Bỏ qua món này', callback_data: 'r:0:' + sid }]] };
};

Finbot.FinanceApp.prototype._catText = function (cat) {
  var meta = Finbot.Parsing.CATEGORIES[cat];
  return meta ? meta[1] + ' ' + meta[0] : String(cat || '');
};

/**
 * Asks that are due now: [{ chat_id, user_id, household_id, text, markup, tx }]. Nothing is written
 * here; the caller marks each one asked only after Telegram accepted it (markRatingAsked).
 */
Finbot.FinanceApp.prototype.dueRatings = function () {
  var now = this.clock();
  if (now.hour < Finbot.REMINDER_HOUR || now.hour >= Finbot.RATE_LAST_HOUR) return [];
  var todayS = now.isoDate();
  var self = this;
  var asked = {};
  this.store.listRatings({}).forEach(function (r) { asked[r.household_id + ':' + r.tx_sheet_id] = 1; });
  var members = {};
  var mins = {};
  var out = [];
  this.store.listTx({ kind: 'expense', imported: 0 }).forEach(function (t) {
    var hh = t.household_id;
    if (mins[hh] === undefined) {
      mins[hh] = self.rateMin(hh);
      self.store.listMembers(hh).forEach(function (x) { members[hh + ':' + x.user_id] = x; });
    }
    if (!self.isRateCandidate(t, mins[hh])) return;
    if (asked[hh + ':' + t.sheet_id]) return;
    if (self.rateDueDay(t) > todayS) return;
    var mem = members[hh + ':' + t.user_id];
    // Only the member who entered it, and only in that member's own private chat.
    if (!mem || mem.chat_id === null || mem.chat_id === '' || mem.chat_id === undefined) return;
    if (Finbot.cacheGet(self._rateTryKey(hh, t.sheet_id, todayS))) return;
    var text = '⭐ <b>Chấm điểm sau ' + Finbot.RATE_DAYS + ' ngày</b>\n' +
      'Ngày ' + Finbot.fmtDMY(Finbot.parseIsoDate(t.day)) + ' {{u}} ghi khoản <b>' + self.e(t.note) + '</b> ' +
      self.V(t.amount) + ' (' + self.e(self._catText(t.category)) + ').\n' +
      'Dùng một thời gian rồi, {{u}} thấy có đáng tiền không? Bấm 1 (phí tiền) đến 5 (rất đáng).\n' +
      '🔒 Chỉ {{u}} nhận được câu hỏi này.';
    out.push({ chat_id: Number(mem.chat_id), user_id: Number(t.user_id), household_id: hh,
               text: Finbot.personalize(text, t.user_id), markup: self.ratingKeyboard(t.sheet_id), tx: t });
  });
  return out;
};

Finbot.FinanceApp.prototype.markRatingAsked = function (item) {
  var t = item.tx;
  if (this.store.listRatings({ household_id: t.household_id, tx_sheet_id: t.sheet_id }).length) return;
  this.store.insertRating({
    tx_sheet_id: t.sheet_id, household_id: t.household_id, user_id: t.user_id, category: t.category,
    amount: Number(t.amount), day: t.day, asked_at: this.clock().ts(), score: null, rated_at: null
  });
};

/** A failed send is tried again on the next day, not every 10 minutes. */
Finbot.FinanceApp.prototype.markRatingFailed = function (item) {
  Finbot.cachePut(this._rateTryKey(item.household_id, item.tx.sheet_id, this.clock().isoDate()), '1', 86400);
};

Finbot.FinanceApp.prototype._findExpense = function (hh, sid) {
  var rows = this.store.listTx({ household_id: hh, kind: 'expense' });
  for (var i = 0; i < rows.length; i++) if (Number(rows[i].sheet_id) === Number(sid)) return rows[i];
  return null;
};

/**
 * Inline-button answer for a rating ask (callback data "r:<0-5>:<sheet_id>").
 * Returns {toast, text} (raw, not personalized) or null for other data.
 */
Finbot.FinanceApp.prototype.handleRatingAction = function (userId, chatId, data) {
  var mt = /^r:([0-5]):(\d{1,12})$/.exec(String(data || ''));
  if (!mt) return null;
  var m = this.member(userId);
  if (m === null) return { toast: '🔒', text: Finbot.REJECT_TEXT };
  var score = Number(mt[1]), sid = Number(mt[2]);
  var hh = m.household_id;
  var tx = this._findExpense(hh, sid);
  var rows = this.store.listRatings({ household_id: hh, tx_sheet_id: sid });
  var rating = rows.length ? rows[0] : null;
  var owner = rating ? Number(rating.user_id) : (tx ? Number(tx.user_id) : null);
  if (owner !== Number(userId)) return { toast: '🔒 Không phải câu hỏi của {{u}}', text: '🔒 Câu hỏi chấm điểm này chỉ dành cho người đã ghi khoản đó.' };
  if (!tx) {
    return { toast: 'Khoản đã bị xoá', text: '🤷 Khoản này đã bị xoá khỏi sổ nên {{e}} không chấm nữa {{u}} nhé.' };
  }
  var now = this.clock().ts();
  if (!rating) {
    this.store.insertRating({
      tx_sheet_id: sid, household_id: hh, user_id: tx.user_id, category: tx.category,
      amount: Number(tx.amount), day: tx.day, asked_at: now, score: score, rated_at: now
    });
  } else {
    this.store.updateRating(rating, { score: score, rated_at: now });
  }
  var what = '<b>' + this.e(tx.note) + '</b> ' + this.V(tx.amount);
  if (score === 0) {
    return { toast: 'Đã bỏ qua', text: '👌 Đã bỏ qua ' + what + ', không tính vào thống kê.' };
  }
  var tail = score <= Finbot.RATE_REGRET
    ? '\n😔 Ghi nhận món này {{u}} thấy chưa đáng tiền.'
    : (score >= 4 ? '\n👍 Món này đáng tiền, tốt quá {{u}}.' : '');
  return { toast: 'Đã chấm ' + score + '/5',
           text: '⭐ Đã ghi {{u}} chấm ' + what + ': <b>' + score + '/5</b>.' + tail +
                 '\nGõ /danhgia để xem loại chi nào hay hối tiếc nhất.' };
};

Finbot.FinanceApp.prototype._avgText = function (sum, n) {
  var a = Math.round((sum / n) * 10) / 10;
  return String(a).replace('.', ',');
};

/** /danhgia [năm] — summary; /danhgia muc 2tr — set what counts as a big purchase. */
Finbot.FinanceApp.prototype.cmd_danhgia = function (m, args) {
  var hh = m.household_id;
  var a = (args || '').trim();
  var words = a ? a.split(/\s+/) : [];
  var self = this;
  if (words.length && Finbot.Parsing.norm(words[0]) === 'muc') {
    var rest = words.slice(1).join(' ');
    if (!rest) {
      return ['⚙️ Món lớn để {{e}} hỏi lại sau ' + Finbot.RATE_DAYS + ' ngày: chi từ <b>' + this.V(this.rateMin(hh)) +
              '</b> trở lên. Đổi: <code>/danhgia muc 2tr</code>'];
    }
    var am = Finbot.Parsing.pickAmount(rest);
    var amt = am === null ? null : Finbot.Parsing.parseAmount(rest.slice(am.start, am.end));
    if (amt === null || !(amt > 0)) return ['🤔 Số tiền chưa hợp lệ. Ví dụ: <code>/danhgia muc 2tr</code>'];
    this.store.setKv('rate_min:' + hh, Math.round(amt));
    return ['✅ Từ giờ món chi từ <b>' + this.V(Math.round(amt)) + '</b> trở lên sẽ được {{e}} hỏi lại người ghi sau ' +
            Finbot.RATE_DAYS + ' ngày.'];
  }
  var year = this.clock().y;
  if (words.length && /^\d{4}$/.test(words[0])) year = parseInt(words[0], 10);
  else if (words.length) {
    return ['✍️ Cú pháp: <code>/danhgia</code> (năm nay), <code>/danhgia 2027</code>, hoặc <code>/danhgia muc 2tr</code> để đổi mức món lớn.'];
  }
  var txBySid = {};
  this.store.listTx({ household_id: hh, kind: 'expense' }).forEach(function (t) { txBySid[t.sheet_id] = t; });
  var ys = String(year);
  var rows = this.store.listRatings({ household_id: hh }).filter(function (r) {
    return txBySid[r.tx_sheet_id] && String(r.day).slice(0, 4) === ys;
  });
  var rated = rows.filter(function (r) { return r.score !== null && Number(r.score) >= 1; });
  var pending = rows.filter(function (r) {
    return (r.score === null || r.score === '') && Number(r.user_id) === Number(m.user_id);
  });
  var minLine = '⚙️ Món lớn: chi từ ' + this.V(this.rateMin(hh)) + ' (trừ tiết kiệm, trả nợ, hóa đơn). Đổi: <code>/danhgia muc 2tr</code>';
  var lines = ['⭐ <b>Chấm điểm món lớn năm ' + year + '</b>'];
  if (!rated.length) {
    lines.push('Chưa có món nào được chấm. Sau ' + Finbot.RATE_DAYS + ' ngày {{e}} sẽ hỏi riêng người đã ghi món đó, ' +
               'chấm từ 1 (phí tiền) đến 5 (rất đáng).');
  } else {
    lines.push('Đã chấm ' + rated.length + ' món. Điểm càng thấp càng hay hối tiếc (≤' + Finbot.RATE_REGRET + ' điểm = hối tiếc).');
    var cats = {};
    rated.forEach(function (r) {
      var c = cats[r.category] || (cats[r.category] = { sum: 0, n: 0, regret: 0, money: 0 });
      c.sum += Number(r.score); c.n++; c.money += Number(r.amount);
      if (Number(r.score) <= Finbot.RATE_REGRET) c.regret++;
    });
    var keys = Object.keys(cats).sort(function (x, y) {
      var d = cats[x].sum / cats[x].n - cats[y].sum / cats[y].n;
      if (d !== 0) return d;
      return cats[y].regret - cats[x].regret;
    });
    lines.push('', '<b>Theo loại chi</b> (hay hối tiếc nhất ở trên)');
    keys.forEach(function (k) {
      var c = cats[k];
      lines.push('• ' + self.e(self._catText(k)) + ': <b>' + self._avgText(c.sum, c.n) + '/5</b> • ' + c.n + ' món' +
                 (c.regret ? ', ' + c.regret + ' món hối tiếc' : '') + ' • ' + self.V(c.money));
    });
    var names = this.names(hh);
    var per = {};
    rated.forEach(function (r) {
      var p = per[r.user_id] || (per[r.user_id] = { sum: 0, n: 0 });
      p.sum += Number(r.score); p.n++;
    });
    lines.push('', '<b>Theo người</b>');
    Object.keys(per).sort().forEach(function (u) {
      lines.push('• ' + self.e(names[u] || '?') + ': ' + self._avgText(per[u].sum, per[u].n) + '/5 (' + per[u].n + ' món)');
    });
    var mine = rated.filter(function (r) { return Number(r.user_id) === Number(m.user_id); })
      .sort(function (x, y) { return Number(x.score) - Number(y.score) || Number(y.amount) - Number(x.amount); })
      .slice(0, 3);
    if (mine.length) {
      lines.push('', '<b>Món {{u}} chấm thấp nhất</b>');
      mine.forEach(function (r) {
        var t = txBySid[r.tx_sheet_id];
        lines.push('• ' + r.score + '/5 ' + self.e(t.note) + ' ' + self.V(r.amount) + ' (' + Finbot.fmtDM(Finbot.parseIsoDate(r.day)) + ')');
      });
    }
  }
  if (pending.length) {
    lines.push('', '⏳ {{U}} còn ' + pending.length + ' món chưa chấm, nút bấm nằm trong tin {{e}} đã gửi {{u}}.');
  }
  lines.push('', minLine);
  return [lines.join('\n')];
};


/* ---------- wiring into 06_app / 07_webhook (wrappers, no edits there) ---------- */

/** Rating buttons arrive through the same callback path as the Gemini draft buttons. */
Finbot.FinanceApp.prototype._draftActionBeforeRating = Finbot.FinanceApp.prototype.handleDraftAction;
Finbot.FinanceApp.prototype.handleDraftAction = function (userId, chatId, data) {
  if (/^r:/.test(String(data || ''))) return this.handleRatingAction(userId, chatId, data);
  return this._draftActionBeforeRating(userId, chatId, data);
};

Finbot.COMMANDS.push(['danhgia', 'Chấm điểm món lớn sau 30 ngày']);
Finbot.HELP_TEXT = Finbot.HELP_TEXT.replace('\n\n<b>5. Nhắc hẹn đóng tiền</b>',
  '\n/danhgia — món chi lớn (mặc định từ 1tr) được hỏi lại riêng người ghi sau 30 ngày, chấm 1 đến 5; ' +
  'lệnh này xem loại chi nào hay hối tiếc nhất • <code>/danhgia muc 2tr</code> đổi mức món lớn' +
  '\n\n<b>5. Nhắc hẹn đóng tiền</b>');

/** Sends the rating asks that are due. Runs from the existing 10-minute tickReminders trigger. */
Finbot.Webhook.tickRatings = function () {
  var now = Finbot.nowLocal();
  if (now.hour < Finbot.REMINDER_HOUR || now.hour >= Finbot.RATE_LAST_HOUR) return 0;
  var props = (typeof PropertiesService !== 'undefined') ? PropertiesService.getScriptProperties() : null;
  var token = props ? (props.getProperty('TELEGRAM_TOKEN') || props.getProperty('TELEGRAM_BOT_TOKEN')) : null;
  if (!token) return 0;
  var lock = null;
  if (typeof LockService !== 'undefined') {
    try { lock = LockService.getScriptLock(); lock.waitLock(20000); } catch (e) { return 0; }
  }
  var n = 0;
  try {
    var app = new Finbot.FinanceApp(Finbot.Store.open(), Finbot.nowLocal);
    var asks = app.dueRatings();
    for (var i = 0; i < asks.length; i++) {
      if (Finbot.Webhook.send(token, asks[i].chat_id, asks[i].text, asks[i].markup)) {
        app.markRatingAsked(asks[i]);
        n++;
      } else {
        app.markRatingFailed(asks[i]);
      }
    }
  } catch (err) {
    if (typeof Logger !== 'undefined') Logger.log('tickRatings error: ' + err);
  } finally {
    try { if (lock) lock.releaseLock(); } catch (x) {}
  }
  return n;
};

(function () {
  var tickBeforeRating = Finbot.Webhook.tickReminders;
  Finbot.Webhook.tickReminders = function () {
    var r = tickBeforeRating.apply(this, arguments);
    try { Finbot.Webhook.tickRatings(); } catch (e) {
      if (typeof Logger !== 'undefined') Logger.log('tickRatings error: ' + e);
    }
    return r;
  };
})();
