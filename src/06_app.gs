/**
 * Command / message logic for Finbot tài chính. Port of finbot/app.py.
 * Pure: returns reply texts. Sheet writes go through Finbot.Store under the caller's lock.
 */
var Finbot = Finbot || {};

Finbot.START_TEXT = "👋 {{E}} chào {{u}} {name}! {{E}} là <b>Finbot tài chính</b> — trợ lý ghi thu chi của gia đình mình.\n\n✍️ <b>Ghi nhanh</b>: {{u}} cứ nhắn như nói chuyện:\n• <code>ăn trưa 50k</code> • <code>cafe 35.000</code> • <code>đổ xăng 1tr2</code>\n• <code>lương +15tr</code> • <code>+2tr thưởng</code> • <code>bán 500 usd được 12tr5</code>\n(số không có đơn vị như <code>ăn sáng 30</code> được hiểu là 30.000đ)\n\n📊 /homnay /tuan /thang (/today /week /month) — báo cáo\n🔍 /tim grab — tra cứu khoản chi • 📈 /tongket — tóm tắt tuần\n💰 /ngansach 10tr (/budget) — đặt ngân sách tháng\n🧠 /goiy (/advise) — lời khuyên • 💎 /xaxi — chi tiêu xa xỉ\n⏰ /nhac 5 tiền nhà 5tr — nhắc đóng tiền\n🏪 /von, /ban, /kd, /kdthang, /ton, /mon — sổ mua bán\n👨‍👩‍👧 /themthanhvien — mời người nhà dùng chung sổ\n\n{{U}} gõ /help (hoặc /huongdan) để xem hướng dẫn đầy đủ nhé.";
Finbot.HELP_TEXT = "📖 <b>HƯỚNG DẪN ĐẦY ĐỦ</b>\n\n<b>1. Ghi chi tiêu / thu nhập</b>\nNhắn: <i>nội dung + số tiền</i>. Đơn vị: k, nghìn/ngàn, tr/triệu, củ, tỷ, nửa triệu/củ; chấm/phẩy đều được (<code>35.000</code>, <code>1,5tr</code>, <code>2tr5</code> = 2.500.000đ). Ghi lùi ngày: <code>hôm qua</code>, <code>tối qua</code>, <code>18/11</code>.\nThu nhập: thêm dấu <code>+</code> hoặc dùng từ lương/thưởng/thu/nhận/bán đồ/được trả… Dấu <code>-</code> ép thành khoản chi.\n{{E}} tự xếp danh mục: ăn uống, cà phê &amp; đồ uống, di chuyển, hóa đơn &amp; nhà ở, sức khỏe, giáo dục, gia đình, mua sắm, giải trí &amp; du lịch, làm đẹp, quà tặng, tiết kiệm &amp; đầu tư, trả nợ, khác.\n📸 Gửi <b>ảnh hoá đơn</b> hoặc <b>ảnh chuyển khoản</b> (hoặc câu {{e}} chưa hiểu): {{e}} nhờ Gemini đọc rồi hỏi lại, {{u}} bấm Lưu mới ghi.\n\n<b>2. Báo cáo &amp; tra cứu</b>\n/today (/homnay) • /week (/tuan) • /month [tháng] (/thang 11, /thang truoc) • /recent [số] (/gannhat)\n/tim từ_khoá — tìm khoản trong tháng (<code>/tim all từ_khoá</code> tìm cả sổ) • /tongket — tóm tắt tuần\n/undo (/hoantac) — xóa khoản <i>{{u}}</i> vừa ghi (hoặc bấm nút ↩️ Hoàn tác / 🔄 Đổi danh mục ngay dưới tin xác nhận)\n\n<b>3. Ngân sách</b>\n/budget 10tr (/ngansach) — đặt ngân sách chi tiêu tháng (dùng chung cả nhà)\n/budget — xem tình hình • /budget xoa — bỏ ngân sách\n{{E}} cảnh báo 1 lần cho cả nhà khi vừa chạm 80% và 100%.\n\n<b>4. Phân tích</b>\n/advise (/goiy) — lời khuyên dựa trên chính số liệu của {{u}}\n/xaxi — chi tiêu không thiết yếu (mua sắm từ 1 triệu, giải trí, làm đẹp; ăn uống, cà phê &amp; đồ uống chỉ tính khi một khoản trên 3 triệu)\n\n<b>5. Nhắc hẹn đóng tiền</b> (gửi lúc 8:00 sáng)\n/nhac 5 tiền nhà 5tr — ngày 5 hằng tháng\n/nhac 20/11 đóng học 3tr — một lần\n/nhac — xem danh sách • /nhac xoa 3 — xóa nhắc số 3\n\n<b>6. Mua bán</b> (tách riêng sổ cá nhân, lãi tính theo từng món)\n/von 3tr4 Huawei watch fit 5 pro — nhập món mới, {{e}} cấp <b>mã món</b> (vd M1005)\n/von 6tr6 bộ artisan 4 món … — nhập món có số lượng 4 (hỗ trợ ghi ngày như <code>hôm qua</code>, <code>18/11</code>)\n/von 50k ship M1005 — chi phí liên quan, cộng vào giá vốn món M1005\n/ban 3tr7 Huawei watch — {{e}} tự nhận món đang tồn khớp tên (hoặc ghi rõ M1005); <code>2 món</code>, <code>cả bộ</code> = số lượng bán\n/gan M1005 — gắn khoản bán vừa ghi vào món nếu {{e}} chưa nhận ra\n/kd — hôm nay • /kdthang [tháng] — báo cáo kinh doanh tháng • /ton — hàng tồn (kèm số ngày tồn) • /mon M1005 — chi tiết 1 món\n/thuonghieu — từ điển thương hiệu (tự nhận BHX = Bách Hoá Xanh…)\n\n<b>7. Dùng chung với người nhà</b>\n/themthanhvien — chủ sổ tạo mã mời (dùng 1 lần, hạn 24 giờ)\nNgười nhà gửi <code>/join MÃ</code> để vào sổ chung • /thanhvien — xem thành viên";
Finbot.NO_AMOUNT_TEXT = '🤔 {{E}} chưa thấy số tiền trong tin nhắn. Ví dụ: <code>ăn trưa 50k</code> hoặc ' +
  '<code>lương +15tr</code>. {{U}} gõ /help để xem hướng dẫn nhé.';
Finbot.AI_FAIL_TEXT = '😥 Xin lỗi {{u}}, {{e}} không đọc được {what} lúc này. {{U}} gõ tay giúp {{e}} nhé, ví dụ: <code>ăn trưa 50k</code>.';
Finbot.REJECT_TEXT = "🔒 Đây là bot tài chính riêng của một gia đình nên {{e}} chưa thể phục vụ {{u}}.\nNếu {{u}} được mời, {{u}} gửi giúp {{e}} <code>/join MÃ_MỜI</code> nhé.";
Finbot.COMMANDS = [["start", "Bắt đầu / xem hướng dẫn"], ["today", "Báo cáo thu chi hôm nay (/homnay)"], ["week", "Báo cáo 7 ngày qua (/tuan)"], ["month", "Báo cáo tháng (/thang [tháng])"], ["tim", "Tìm khoản chi theo từ khoá"], ["tongket", "Tóm tắt tuần này"], ["undo", "Xóa khoản vừa ghi (/hoantac)"], ["recent", "Các khoản gần nhất (/gannhat)"], ["budget", "Đặt ngân sách tháng (/ngansach)"], ["advise", "Lời khuyên tài chính (/goiy)"], ["xaxi", "Phân tích chi tiêu xa xỉ"], ["nhac", "Thêm nhắc hẹn đóng tiền"], ["ban", "Ghi doanh thu bán hàng"], ["von", "Ghi chi phí kinh doanh"], ["kd", "Báo cáo kinh doanh hôm nay"], ["kdthang", "Báo cáo kinh doanh tháng"], ["ton", "Hàng tồn kho (kèm số ngày tồn)"], ["mon", "Chi tiết 1 mã món kinh doanh"], ["gan", "Gắn khoản bán vừa ghi vào mã món"], ["thuonghieu", "Từ điển thương hiệu: tra / thêm / xóa"], ["help", "Hướng dẫn đầy đủ (/huongdan)"]];
Finbot.EXTRA_COMMANDS = [["themthanhvien", "Tạo mã mời người nhà dùng chung"], ["join", "Tham gia sổ chung bằng mã mời"], ["thanhvien", "Xem thành viên sổ chung"]];

Finbot.NEW_ITEM = { _newItem: true };

Finbot.ITEM_CODE_RE = /(?<![A-Za-z0-9])[Mm](\d{1,9})(?![A-Za-z0-9])/g;
Finbot.QTY_RE = /(?<![A-Za-z0-9_\p{L}\p{N}.,])(\d{1,4})\s*(?:món|mon|cái|cai|chiếc|chiec|bộ|con|pcs)(?![A-Za-z0-9_\p{L}\p{N}])|(?<![A-Za-z0-9_\p{L}\p{N}])[xX](\d{1,4})(?![A-Za-z0-9_\p{L}\p{N}])/giu;
Finbot.ALL_RE = /(?<![A-Za-z0-9_\p{L}\p{N}])(?:cả bộ|ca bo|nguyên bộ|nguyen bo|bán hết|ban het|full ?set)(?![A-Za-z0-9_\p{L}\p{N}])/giu;
Finbot.MATCH_STOP = {
  ban: 1, cho: 1, khach: 1, da: 1, duoc: 1, mot: 1, bo: 1, mon: 1, cai: 1, chiec: 1,
  ca: 1, nguyen: 1, het: 1, full: 1, set: 1, fullset: 1, gia: 1, lai: 1, tien: 1,
  hang: 1, sp: 1, san: 1, pham: 1, nhap: 1, cua: 1, va: 1, voi: 1, con: 1, x: 1,
  pro: 1, the: 1, of: 1
};

Finbot.itemCode = function (sheetId) {
  return 'M' + Number(sheetId);
};

Finbot.parseQty = function (note) {
  var allRe = new RegExp(Finbot.ALL_RE.source, 'giu');
  if (allRe.test(note || '')) return [null, true];
  var re = new RegExp(Finbot.QTY_RE.source, 'giu');
  var mt = re.exec(note || '');
  if (!mt) return [null, false];
  var q = parseInt(mt[1] || mt[2], 10);
  return [q > 0 ? q : null, false];
};

Finbot._matchTokens = function (text) {
  var out = {}, parts = Finbot.Brands.normAlias(text).split(/\s+/);
  for (var i = 0; i < parts.length; i++) {
    var t = parts[i];
    if (!t || Finbot.MATCH_STOP[t] || (/^\d+$/.test(t) && t.length <= 2)) continue;
    out[t] = 1;
  }
  return out;
};

Finbot.matchItem = function (items, note) {
  var words = Finbot._matchTokens(note);
  var scored = [];
  Object.keys(items).forEach(function (k) {
    var it = items[k];
    if (Finbot.Profit.remaining(it) === 0) return;
    var other = Finbot._matchTokens(it.name + ' ' + it.brand);
    var score = 0, w;
    for (w in words) if (words.hasOwnProperty(w) && other[w]) score++;
    if (score) scored.push([score, it]);
  });
  scored.sort(function (a, b) { return b[0] - a[0]; });
  var cands = scored.map(function (s) { return s[1]; });
  if (scored.length && (scored.length === 1 || scored[0][0] > scored[1][0])) return [scored[0][1], cands];
  return [null, cands];
};

Finbot.resolveSector = function (text) {
  var key = Finbot.Brands.normAlias(text);
  var secs = Finbot.Brands.SECTORS.concat([Finbot.Brands.OTHER_SECTOR]);
  for (var i = 0; i < secs.length; i++) {
    var n = Finbot.Brands.normAlias(secs[i]);
    if (key.length >= 3 && n.indexOf(key) === 0) return secs[i];
  }
  return null;
};

Finbot.botUsername = function () {
  var u = '';
  if (typeof PropertiesService !== 'undefined') {
    try { u = PropertiesService.getScriptProperties().getProperty('BOT_USERNAME') || ''; } catch (e) {}
  }
  return u || 'ExampleFinanceBot';
};

Finbot.FinanceApp = function (store, clock) {
  this.store = store;
  this.clock = clock || Finbot.nowLocal;
  this.brands = new Finbot.Brands.BrandBook(store);
  this.brands.seedIfNeeded();
};

Finbot.FinanceApp.prototype.e = function (s) { return Finbot.escapeHtml(s); };
Finbot.FinanceApp.prototype.V = function (n) { return Finbot.Parsing.fmtVnd(n); };

Finbot.FinanceApp.prototype.member = function (userId) {
  return this.store.getMember(userId);
};

Finbot.FinanceApp.prototype.names = function (hh) {
  var map = {};
  this.store.listMembers(hh).forEach(function (r) {
    map[r.user_id] = r.sheet_name || r.name;
  });
  return map;
};

Finbot.FinanceApp.displayName = function (m) {
  return m.sheet_name || m.name;
};

Finbot.FinanceApp.who = function (row, names) {
  return names[row.user_id] || row.author_label || '?';
};

Finbot.FinanceApp.prototype.isLux = function (row) {
  return Finbot.Parsing.rowIsLuxury(row);
};

Finbot.FinanceApp.prototype.nextSheetId = function (space) {
  var S = Finbot.Schema;
  var seq = parseInt(this.store.getKv('sheet_seq:' + space, '0'), 10) || 0;
  // Fast path: trust the monotonic counter. Scanning Chi/Thu (maxLedgerId) or
  // the full _transactions tab on every message forces Sheets to recalculate
  // the Báo cáo ARRAYFORMULA/MAP/LAMBDA block that references those tabs,
  // which is what made each message take ~40s. Only scan when seq is missing
  // or still below the id floor (first use / tests / recovered kv).
  if (seq >= S.SHEET_ID_FLOOR) {
    var nidFast = seq + 1;
    this.store.setKv('sheet_seq:' + space, nidFast);
    return nidFast;
  }
  var mx = 0;
  if (space === S.SPACE_REMINDER) {
    this.store.listReminders({}).forEach(function (r) {
      if (r.sheet_id && r.sheet_id > mx) mx = r.sheet_id;
    });
  } else {
    var kinds = S.kindsInSpace(space);
    this.store.listTx({ kinds: kinds }).forEach(function (r) {
      if (r.sheet_id && r.sheet_id > mx) mx = r.sheet_id;
    });
  }
  var hist = parseInt(this.store.getKv('sheet_max:' + space, '0'), 10) || 0;
  var ledger = 0;
  if (this.store.maxLedgerId) ledger = this.store.maxLedgerId(space) || 0;
  var nid = Math.max(S.SHEET_ID_FLOOR, mx + 1, hist + 1, ledger + 1);
  this.store.setKv('sheet_seq:' + space, nid);
  return nid;
};

Finbot.FinanceApp.prototype.memberCount = function (hh) {
  return this.store.listMembers(hh).length;
};

Finbot.FinanceApp.prototype.budget = function (hh) {
  return this.store.getBudget(hh);
};

Finbot.FinanceApp.prototype.sumKind = function (hh, kind, d1, d2) {
  return this.store.sumKind(hh, kind, d1.isoDate(), d2.isoDate());
};

Finbot.FinanceApp.prototype.txs = function (hh, kinds, d1, d2) {
  var rows = this.store.listTx({ household_id: hh, kinds: kinds, d1: d1.isoDate(), d2: d2.isoDate() });
  rows.sort(function (a, b) {
    if (a.ts < b.ts) return -1;
    if (a.ts > b.ts) return 1;
    return a.id - b.id;
  });
  return rows;
};

/** `day` (YYYY-MM-DD, optional) back-dates the entry, e.g. the date printed on a receipt. */
Finbot.FinanceApp.prototype.addTx = function (m, kind, amount, category, note, biz, day) {
  var now = this.clock();
  var S = Finbot.Schema;
  var sid = this.nextSheetId(S.spaceForKind(kind));
  biz = biz ? Object.assign({}, biz) : {};
  if (biz.item_key === Finbot.NEW_ITEM) biz.item_key = Finbot.itemCode(sid);
  var tx = {
    user_id: m.user_id,
    household_id: m.household_id,
    kind: kind,
    amount: Math.round(Number(amount)),
    category: category,
    note: note,
    ts: day ? day + 'T' + now.isoTime() : now.ts(),
    day: day || now.isoDate(),
    sheet_id: sid,
    author_label: Finbot.FinanceApp.displayName(m),
    biz_category: biz.biz_category || null,
    brand: biz.brand || null,
    item_type: biz.item_type || null,
    item_key: biz.item_key || null,
    qty: biz.qty === undefined ? null : biz.qty,
    imported: 0,
    luxury: null,
    product: null
  };
  var saved = this.store.insertTx(tx);
  this._notice(m, 'add', saved);
  return saved;
};

/**
 * Tell the other members of the household when someone adds or /undo-es a personal
 * entry (An, 22/11/2026). Collected while handling one update; doPost sends them
 * after the reply, so an update that is already seen (Telegram/proxy resend) never
 * notifies twice. Business entries are announced too (An, 22/11/2026).
 */
Finbot.NOTIFY_KINDS = { expense: 'chi', income: 'thu', biz_cost: 'chi phí KD', biz_rev: 'doanh thu' };

Finbot.FinanceApp.prototype._notice = function (m, action, t) {
  if (!t || !Finbot.NOTIFY_KINDS[t.kind]) return;
  if (!this.notices) this.notices = [];
  this.notices.push({ m: m, action: action, t: t });
};

/** One message per recipient for this update: [{ user_id, chat_id, text }]. */
Finbot.FinanceApp.prototype.buildNotices = function () {
  var list = this.notices || [];
  var alerts = this.budgetAlerts || [];
  if (!list.length && !alerts.length) return [];
  var self = this;
  var m = list.length ? list[0].m : alerts[0].m;
  var line = function (n) {
    var meta = Finbot.Parsing.CATEGORIES[n.t.category];
    var label = meta ? meta[0] : (n.t.biz_category || '');
    return Finbot.NOTIFY_KINDS[n.t.kind] + ' ' + self.e(n.t.note) + ' ' + self.V(n.t.amount) + (label ? ', ' + self.e(label) : '');
  };
  var who = '<b>' + this.e(Finbot.FinanceApp.displayName(m)) + '</b>';
  var parts = [];
  if (list.length === 1) {
    parts.push('🔔 ' + who + (list[0].action === 'undo' ? ' vừa xoá khoản ' : ' vừa ghi ') + line(list[0]));
  } else if (list.length > 1) {
    parts.push('🔔 ' + who + ' vừa ghi ' + list.length + ' khoản:\n' + list.map(function (n) {
      return '• ' + (n.action === 'undo' ? 'xoá ' : '') + line(n);
    }).join('\n'));
  }
  alerts.forEach(function (a) { parts.push(a.text); });
  var text = parts.join('\n');
  return this.store.listMembers(m.household_id).filter(function (r) {
    return Number(r.user_id) !== Number(m.user_id) && r.chat_id !== '' && r.chat_id != null;
  }).map(function (r) {
    return { user_id: r.user_id, chat_id: r.chat_id, text: text };
  });
};

Finbot.FinanceApp.prototype._budgetAlertKey = function (hh, today) {
  return 'budget_alert:' + hh + ':' + today.y + '-' + Finbot.pad2(today.m);
};

Finbot.FinanceApp.prototype._resetBudgetAlert = function (hh) {
  var key = this._budgetAlertKey(hh, this.clock().date());
  if (this.store.getKv(key, '')) this.store.setKv(key, '');
};

Finbot.FinanceApp.prototype.budgetStatusLines = function (hh, justAdded, actor) {
  justAdded = justAdded || 0;
  var b = this.budget(hh);
  if (!b) return [];
  var today = this.clock().date();
  var bounds = Finbot.monthBounds(today);
  var spent = this.sumKind(hh, 'expense', bounds[0], bounds[1]);
  var left = b - spent;
  var used = Finbot.pct(spent, b);
  var V = this.V.bind(this);
  var pctRounded = Math.round(used);
  // Direct views (/budget, /month, /undo) always show full status.
  if (!justAdded) {
    var full = ['💰 Ngân sách tháng: đã dùng ' + V(spent) + '/' + V(b) + ' (' + pctRounded + '%), còn lại ' + V(Math.max(left, 0))];
    if (used >= 100) {
      var mFull = left < 0 ? '🚨 Đã VƯỢT ngân sách tháng ' + V(-left) : '🚨 Đã dùng hết 100% ngân sách tháng';
      full.push(mFull + '! Cân nhắc dừng các khoản không cần thiết nhé.');
    } else if (used >= 80) {
      full.push('⚠️ Đã dùng trên 80% ngân sách tháng, chi tiêu chậm lại chút nhé.');
    }
    return full;
  }
  // After an expense: fire the strong alert ONCE per threshold (80% / 100%) per month for the whole household;
  // subsequent entries stay a compact 1-line summary instead of spamming 2 lines every time.
  var key = this._budgetAlertKey(hh, today);
  var lastLevel = parseInt(this.store.getKv(key, '0'), 10) || 0;
  var newLevel = used >= 100 ? 100 : (used >= 80 ? 80 : 0);
  if (newLevel > lastLevel) {
    this.store.setKv(key, String(newLevel));
    var warn = newLevel >= 100
      ? ((left < 0 ? '🚨 Đã VƯỢT ngân sách tháng ' + V(-left) : '🚨 Đã dùng hết 100% ngân sách tháng') + '! Cân nhắc dừng các khoản không cần thiết nhé.')
      : '⚠️ Vừa chạm mốc 80% ngân sách tháng, chi tiêu chậm lại chút nhé.';
    if (actor) {
      if (!this.budgetAlerts) this.budgetAlerts = [];
      this.budgetAlerts.push({
        m: actor,
        text: warn + ' (' + V(spent) + '/' + V(b) + ', ' + pctRounded + '%)'
      });
    }
    return [
      '💰 Ngân sách tháng: đã dùng ' + V(spent) + '/' + V(b) + ' (' + pctRounded + '%), còn lại ' + V(Math.max(left, 0)),
      warn
    ];
  }
  if (used >= 100) {
    return ['💰 Ngân sách tháng: ' + V(spent) + '/' + V(b) + ' (' + pctRounded + '% — vượt ' + V(Math.max(-left, 0)) + ')'];
  }
  if (used >= 80) {
    return ['💰 Ngân sách tháng: ' + V(spent) + '/' + V(b) + ' (' + pctRounded + '%, đã trên 80% — còn ' + V(Math.max(left, 0)) + ')'];
  }
  return ['💰 Ngân sách tháng: đã dùng ' + V(spent) + '/' + V(b) + ' (' + pctRounded + '%), còn lại ' + V(Math.max(left, 0))];
};

/**
 * Detect an unusually large personal expense (>= 3x the 90-day average for that category, at least 500.000đ,
 * with >= 3 prior entries in that category, excluding bills/rent/debt). Called BEFORE insertTx so _transactions
 * is read from the existing tab cache without extra Sheets API calls.
 */
Finbot.ANOMALY_SKIP_CATS = { hoa_don: 1, tra_no: 1, tiet_kiem: 1, qua_tang: 1 };
Finbot.ANOMALY_MIN_AMOUNT = 500000;
Finbot.ANOMALY_MIN_SAMPLES = 3;
Finbot.ANOMALY_RATIO = 3;

Finbot.FinanceApp.prototype._anomalyLine = function (hh, category, amount) {
  if (!amount || amount < Finbot.ANOMALY_MIN_AMOUNT || Finbot.ANOMALY_SKIP_CATS[category]) return null;
  var today = this.clock().date();
  var from = today.add({ days: -90 }).isoDate();
  var prev = this.store.listTx({ household_id: hh, kind: 'expense', category: category, d1: from });
  if (prev.length < Finbot.ANOMALY_MIN_SAMPLES) return null;
  var sum = 0;
  for (var i = 0; i < prev.length; i++) sum += Number(prev[i].amount);
  var avg = sum / prev.length;
  if (avg <= 0 || amount < avg * Finbot.ANOMALY_RATIO) return null;
  var ratio = Math.round((amount / avg) * 10) / 10;
  var label = (Finbot.Parsing.CATEGORIES[category] || [category])[0];
  return '📈 Khoản này cao gấp ' + ratio + ' lần mức trung bình nhóm ' + this.e(label) + ' (' + this.V(avg) + ').';
};

Finbot.FinanceApp.prototype.handle = function (userId, chatId, name, text, chatType) {
  try {
    return Finbot.personalizeAll(
      this._handle(userId, chatId, (name || '').trim() || ('User ' + userId), text || '', chatType || 'private'), userId);
  } catch (ex) {
    if (typeof Logger !== 'undefined') Logger.log('handler error: ' + ex);
    if (typeof console !== 'undefined') console.error(ex);
    return Finbot.personalizeAll(['😥 Xin lỗi {{u}}, {{e}} gặp lỗi khi xử lý tin này. {{U}} thử lại giúp {{e}} nhé.'], userId);
  }
};

Finbot.FinanceApp.prototype._handle = function (userId, chatId, name, text, chatType) {
  this.replyMarkup = null;
  text = String(text).trim();
  if (!text) return [];
  var cmd = null, args = '';
  if (text.charAt(0) === '/') {
    var head;
    var sp = text.indexOf(' ');
    if (sp < 0) { head = text; args = ''; }
    else { head = text.slice(0, sp); args = text.slice(sp + 1); }
    if (head.indexOf('\n') >= 0) {
      var parts = head.split('\n');
      head = parts[0];
      args = (parts.slice(1).join('\n') + ' ' + args).trim();
    }
    cmd = head.slice(1).split('@')[0].toLowerCase();
    args = args.trim();
  }
  var m = this.member(userId);
  if (m === null) {
    var hhExists = this.store.countHouseholds() > 0;
    if (!hhExists) {
      if (cmd === 'start') return this._createOwner(userId, chatId, name, chatType);
      return ['👋 {{U}} gõ /start để bắt đầu nhé.'];
    }
    if (cmd === 'join') return this.cmd_join(userId, chatId, name, args, chatType);
    return [Finbot.REJECT_TEXT];
  }
  if (m.name !== name || (chatType === 'private' && Number(m.chat_id) !== Number(chatId))) {
    this.store.updateMember(userId, { name: name, chat_id: chatType === 'private' ? chatId : m.chat_id });
    m = this.member(userId);
  }
  if (cmd === null) return this.freeText(m, text);
  if (cmd === 'join') return ['✅ {{U}} đã ở trong sổ chung rồi.'];
  if (!/^[a-z]+$/.test(cmd || '')) return ['🤔 {{E}} chưa hiểu lệnh này. {{U}} gõ /help để xem các lệnh nhé.'];
  var fn = this['cmd_' + cmd];
  if (typeof fn !== 'function') return ['🤔 {{E}} chưa hiểu lệnh này. {{U}} gõ /help để xem các lệnh nhé.'];
  return fn.call(this, m, args);
};

Finbot.FinanceApp.prototype._createOwner = function (userId, chatId, name, chatType) {
  var now = this.clock().iso();
  var hh = this.store.insertHousehold(userId, now);
  this.store.insertMember({
    user_id: userId, household_id: hh, name: name, role: 'owner',
    chat_id: chatType === 'private' ? chatId : '', joined_at: now, sheet_name: null
  });
  return [Finbot.START_TEXT.replace('{name}', this.e(name)) +
    '\n\n🔑 {{U}} là <b>chủ sổ</b>. Người lạ sẽ không dùng được bot; muốn mời người nhà thì {{u}} gõ /themthanhvien.'];
};

Finbot.PARSE_ERROR_TEXT = {
  zero: '🤔 Số tiền phải lớn hơn 0 {{u}} nhé.',
  bad_date: '🤔 Ngày <b>{detail}</b> không có thật. {{U}} gõ lại giúp {{e}}, ví dụ: <code>phở 50k 18/11</code>.',
  future_date: '🤔 Ngày <b>{detail}</b> nằm ở tương lai nên {{e}} chưa ghi thu chi. Nếu {{u}} muốn đặt nhắc đóng tiền, dùng <code>/nhac</code> nhé.',
  multi_date: '🤔 Tin nhắn có nhiều ngày khác nhau. {{U}} tách mỗi ngày một tin giúp {{e}} nhé.',
  foreign: '🤔 {{E}} chưa tự đổi ngoại tệ (<b>{detail}</b>). {{U}} gõ lại số tiền bằng VND giúp {{e}}, ví dụ: <code>ăn tối 2tr5</code>.',
  foreign_sell: '🤔 {{E}} thấy {{u}} bán ngoại tệ (<b>{detail}</b>) nhưng chưa thấy số VND thực nhận. {{U}} gõ thêm số tiền nhận được giúp {{e}} nhé, ví dụ: <code>bán 500 usd được 12tr5</code>.',
  multi_amount: '🤔 {{E}} thấy nhiều số tiền trong một khoản nên chưa ghi. Nhiều khoản thì {{u}} ngăn bằng dấu phẩy, ví dụ: <code>grab 20k, cơm 40k</code>.'
};
/** Entries at or above this amount wait for /xacnhan before being written. */
Finbot.CONFIRM_AMOUNT = 1000000000;
Finbot.CONFIRM_TTL = 600;

Finbot.FinanceApp.prototype._confirmKey = function (m) {
  return 'confirm:' + m.household_id + ':' + m.user_id;
};

Finbot.FinanceApp.prototype.freeText = function (m, text) {
  var parsed;
  try {
    parsed = Finbot.Parsing.parseMessage(text, this.clock().date());
  } catch (pe) {
    if (!pe || !pe.code) throw pe;
    if (pe.code === 'too_large') {
      return ['🤔 Số tiền quá lớn (tối đa ' + this.V(Finbot.Parsing.MAX_AMOUNT) + '). {{U}} kiểm tra lại giúp {{e}} nhé.'];
    }
    return [Finbot.PARSE_ERROR_TEXT[pe.code].replace('{detail}', this.e(pe.detail))];
  }
  if (parsed === null) {
    if (this.aiFallback) {
      // The webhook reads this after releasing the lock and asks Gemini for a draft.
      this.aiRequest = { text: text, userId: m.user_id };
      return [];
    }
    return [Finbot.NO_AMOUNT_TEXT];
  }
  var big = parsed.entries.filter(function (en) { return en.amount >= Finbot.CONFIRM_AMOUNT; });
  if (big.length) {
    Finbot.cachePut(this._confirmKey(m), JSON.stringify(parsed), Finbot.CONFIRM_TTL);
    var self = this;
    return ['⚠️ Số tiền rất lớn: ' + big.map(function (en) { return '<b>' + self.V(en.amount) + '</b> (' + self.e(en.note) + ')'; }).join(', ') +
            '.\n{{U}} gõ /xacnhan trong 10 phút để {{e}} ghi, nhầm thì gõ lại khoản đúng nhé.'];
  }
  return [this.recordEntries(m, parsed)];
};

/** Write the large entry held by freeText once the member confirms it. */
Finbot.FinanceApp.prototype.cmd_xacnhan = function (m) {
  var key = this._confirmKey(m);
  var raw = Finbot.cacheGet(key);
  if (!raw) return ['🤷 Không có khoản nào đang chờ xác nhận (hoặc đã quá 10 phút). {{U}} gõ lại khoản cần ghi nhé.'];
  Finbot.cacheRemove(key);
  return [this.recordEntries(m, JSON.parse(raw))];
};

/** Record the result of Parsing.parseMessage: one entry keeps the detailed reply, several get one summary. */
Finbot.FinanceApp.prototype.recordEntries = function (m, parsed) {
  var entries = parsed.entries;
  var kindOf = function (en) { return en.income ? 'income' : 'expense'; };
  if (entries.length === 1) {
    var one = entries[0];
    return this.recordEntry(m, kindOf(one), one.amount, one.category, one.note, parsed.day);
  }
  var self = this;
  var spent = 0;
  var cats = [];
  var when = parsed.day && parsed.day !== this.clock().isoDate() ? ' (ngày ' + Finbot.fmtDMY(Finbot.parseIsoDate(parsed.day)) + ')' : '';
  var lines = ['✅ Đã ghi ' + entries.length + ' khoản' + when + ':'];
  entries.forEach(function (en) {
    var kind = kindOf(en);
    var category = en.category;
    var brand = en.income ? null : self.brands.match(en.note);
    if (brand && category === 'khac' && Finbot.Parsing.KEYWORDS[brand.spend_category]) category = brand.spend_category;
    self.addTx(m, kind, en.amount, category, en.note, null, parsed.day);
    var meta = Finbot.Parsing.CATEGORIES[category];
    var lux = !en.income && Finbot.Parsing.isLuxury(category, en.amount, en.note);
    lines.push('• ' + (en.income ? 'Thu' : 'Chi') + ' ' + self.V(en.amount) + ' — ' + meta[1] + ' ' + self.e(meta[0]) +
               ' • ' + self.e(en.note) + (lux ? ' 💎 (xa xỉ)' : ''));
    if (!en.income) {
      spent += en.amount;
      if (cats.indexOf(category) < 0) cats.push(category);
    }
  });
  lines = lines.concat(this.budgetStatusLines(m.household_id, spent, m));
  cats.forEach(function (c) { lines = lines.concat(self.catBudgetLines(m.household_id, c)); });
  lines.push('↩️ Ghi nhầm? Mỗi lần gõ /undo xóa một khoản, từ khoản ghi sau cùng.');
  return lines.join('\n');
};

Finbot.FinanceApp.prototype._txActionMarkup = function (txId) {
  return {
    inline_keyboard: [[
      { text: '🔄 Đổi danh mục', callback_data: 't:c:' + txId },
      { text: '↩️ Hoàn tác', callback_data: 't:u:' + txId }
    ]]
  };
};

Finbot.FinanceApp.prototype._categoryPickerMarkup = function (prefix, income, backData) {
  var cats = income
    ? ['luong', 'thuong', 'thu_khac']
    : this.expenseCats();
  var rows = [];
  for (var i = 0; i < cats.length; i += 2) {
    var row = [];
    for (var j = i; j < i + 2 && j < cats.length; j++) {
      var k = cats[j];
      var meta = Finbot.Parsing.CATEGORIES[k];
      row.push({ text: meta[1] + ' ' + meta[0], callback_data: prefix + k });
    }
    rows.push(row);
  }
  rows.push([{ text: '❌ Huỷ', callback_data: backData }]);
  return { inline_keyboard: rows };
};

/** Write one personal entry (typed or confirmed from a Gemini draft) and build the reply. */
Finbot.FinanceApp.prototype.recordEntry = function (m, kind, amount, category, note, day) {
  var income = kind === 'income';
  var brand = income ? null : this.brands.match(note);
  if (brand && category === 'khac' && Finbot.Parsing.KEYWORDS[brand.spend_category]) {
    category = brand.spend_category;
  }
  var anomaly = income ? null : this._anomalyLine(m.household_id, category, amount);
  var saved = this.addTx(m, kind, amount, category, note, null, day);
  this.replyMarkup = this._txActionMarkup(saved.id);
  var meta = Finbot.Parsing.CATEGORIES[category];
  var label = meta[0], emoji = meta[1], lux = Finbot.Parsing.isLuxury(category, amount, note);
  var when = day && day !== this.clock().isoDate() ? ' (ngày ' + Finbot.fmtDMY(Finbot.parseIsoDate(day)) + ')' : '';
  var lines;
  if (income) {
    lines = ['✅ Đã ghi <b>thu</b> ' + this.V(amount) + when, emoji + ' ' + this.e(label) + ' • ' + this.e(note)];
  } else {
    lines = ['✅ Đã ghi <b>chi</b> ' + this.V(amount) + when,
             emoji + ' ' + this.e(label) + ' • ' + this.e(note) + (lux ? ' 💎 (xa xỉ)' : '')];
    if (brand) lines.push('🏷️ ' + this.e(brand.name) + ' (' + this.e(brand.subsector || brand.sector) + ')');
    if (anomaly) lines.push(anomaly);
  }
  lines = lines.concat(this.budgetStatusLines(m.household_id, income ? 0 : amount, m));
  if (!income) lines = lines.concat(this.catBudgetLines(m.household_id, category));
  lines.push('↩️ Ghi nhầm? Bấm nút bên dưới hoặc gõ /undo');
  return lines.join('\n');
};

/**
 * Inline-button answer for Gemini drafts ("d:...") and recorded transactions ("t:...").
 * Returns {toast, text, markup?, editText?, editMarkup?} (raw, not personalized) or null.
 */
Finbot.FinanceApp.prototype.handleCallback = function (userId, chatId, data) {
  var s = String(data || '');
  if (s.indexOf('t:') === 0) return this.handleTxAction(userId, chatId, s);
  return this.handleDraftAction(userId, chatId, s);
};

Finbot.FinanceApp.prototype.handleTxAction = function (userId, chatId, data) {
  var mt = /^t:([ucsx]):(\d+)(?::([a-z_]+))?$/.exec(String(data || ''));
  if (!mt) return null;
  var action = mt[1], txId = parseInt(mt[2], 10), newCat = mt[3] || '';
  var m = this.member(userId);
  if (m === null) return { toast: '🔒', text: Finbot.REJECT_TEXT };
  if (action === 'x') return { toast: 'Đã huỷ', editMarkup: { inline_keyboard: [] } };
  var tx = this.store.getTx(txId);
  if (!tx || Number(tx.household_id) !== Number(m.household_id)) {
    return { toast: 'Không tìm thấy', text: '📭 Khoản này đã được xóa trước đó hoặc không còn tồn tại.' };
  }
  if (Number(tx.user_id) !== Number(m.user_id) && m.role !== 'owner') {
    return { toast: 'Không có quyền', text: '🔒 Chỉ người ghi hoặc chủ sổ mới chỉnh/xóa được khoản này.' };
  }
  if (action === 'u') {
    this.store.deleteTx(tx.id);
    this._notice(m, 'undo', tx);
    var kind = { expense: 'chi', income: 'thu', biz_rev: 'doanh thu', biz_cost: 'chi phí KD' }[tx.kind] || tx.kind;
    var when = tx.ts.slice(8, 10) + '/' + tx.ts.slice(5, 7) + ' ' + tx.ts.slice(11, 16);
    var lines = ['🗑️ Đã xóa khoản ' + kind + ' ' + this.V(tx.amount) + ' — ' + this.e(tx.note) + ' (' + when + ')'];
    if (tx.kind === 'expense') lines = lines.concat(this.budgetStatusLines(m.household_id));
    return { toast: 'Đã xóa', text: lines.join('\n') };
  }
  if (action === 'c') {
    if (tx.kind !== 'expense' && tx.kind !== 'income') {
      return { toast: 'Không hỗ trợ', text: 'ℹ️ Đổi danh mục chỉ áp dụng cho khoản thu/chi cá nhân.' };
    }
    return {
      toast: 'Chọn danh mục mới',
      editMarkup: this._categoryPickerMarkup('t:s:' + tx.id + ':', tx.kind === 'income', 't:x:' + tx.id)
    };
  }
  if (action === 's') {
    if (!Finbot.Parsing.CATEGORIES[newCat]) return { toast: 'Danh mục sai' };
    var income = tx.kind === 'income';
    var isIncCat = !!Finbot.Parsing.INCOME_KEYWORDS[newCat];
    if (income !== isIncCat) return { toast: 'Sai loại danh mục' };
    this.store.updateTx(tx.id, { category: newCat });
    var meta = Finbot.Parsing.CATEGORIES[newCat];
    return {
      toast: 'Đã đổi danh mục',
      text: '✅ Đã đổi danh mục khoản <b>' + this.e(tx.note) + '</b> (' + this.V(tx.amount) + ') sang ' + meta[1] + ' <b>' + this.e(meta[0]) + '</b>.'
    };
  }
  return null;
};

/**
 * Inline-button answer for a Gemini draft:
 * - d:s:<id> save, d:e:<id> manual retype, d:c:<id> cancel
 * - d:m:<id> open quick-edit menu, d:t:<id> toggle Thu/Chi, d:k:<id>:<cat> set category, d:b:<id> back
 */
Finbot.FinanceApp.prototype.handleDraftAction = function (userId, chatId, data) {
  var mt = /^d:([secmtkb]):(\w{1,40})(?::([a-z_]+))?$/.exec(String(data || ''));
  if (!mt) return null;
  var action = mt[1], draftId = mt[2], catArg = mt[3] || '';
  var m = this.member(userId);
  if (m === null) return { toast: '🔒', text: Finbot.REJECT_TEXT };
  var draft = Finbot.Gemini.loadDraft(chatId, draftId);
  if (!draft || Number(draft.user_id) !== Number(userId)) {
    return { toast: 'Hết hạn', text: '⌛ Bản nháp này đã hết hạn hoặc đã xử lý rồi {{u}}. {{U}} gửi lại ảnh hoặc gõ khoản đó giúp {{e}} nhé.' };
  }
  var draftKb = function (id) {
    return {
      inline_keyboard: [
        [
          { text: '✅ Lưu', callback_data: 'd:s:' + id },
          { text: '✏️ Sửa', callback_data: 'd:e:' + id },
          { text: '❌ Huỷ', callback_data: 'd:c:' + id }
        ],
        [{ text: '🔄 Đổi danh mục / Thu-Chi', callback_data: 'd:m:' + id }]
      ]
    };
  };
  if (action === 'm') {
    var picker = this._categoryPickerMarkup('d:k:' + draftId + ':', draft.kind === 'income', 'd:b:' + draftId);
    picker.inline_keyboard.unshift([{
      text: draft.kind === 'income' ? '💸 Đổi sang Chi tiêu' : '💵 Đổi sang Thu nhập',
      callback_data: 'd:t:' + draftId
    }]);
    return { toast: 'Chọn mục cần đổi', editMarkup: picker };
  }
  if (action === 'b') {
    return { toast: 'Quay lại', editText: this.draftText(draft, !!draft.photo), markup: draftKb(draftId) };
  }
  if (action === 't') {
    draft.kind = draft.kind === 'income' ? 'expense' : 'income';
    draft.category = Finbot.Parsing.categorize(draft.note + ' ' + (draft.merchant || ''), draft.kind === 'income');
    Finbot.Gemini.saveDraft(chatId, draftId, draft);
    return {
      toast: draft.kind === 'income' ? 'Đã đổi sang Thu' : 'Đã đổi sang Chi',
      editText: this.draftText(draft, !!draft.photo),
      markup: draftKb(draftId)
    };
  }
  if (action === 'k') {
    if (!Finbot.Parsing.CATEGORIES[catArg]) return { toast: 'Danh mục sai' };
    draft.category = catArg;
    Finbot.Gemini.saveDraft(chatId, draftId, draft);
    return {
      toast: 'Đã đổi danh mục',
      editText: this.draftText(draft, !!draft.photo),
      markup: draftKb(draftId)
    };
  }
  Finbot.Gemini.dropDraft(chatId, draftId);
  if (action === 'c') return { toast: 'Đã huỷ', text: '🗑️ {{E}} đã huỷ, không ghi khoản này.' };
  if (action === 'e') {
    return { toast: 'Gõ lại giúp {{e}} nhé',
             text: '✏️ {{U}} gõ lại khoản đúng giúp {{e}} nhé, ví dụ: <code>' + (draft.kind === 'income' ? '+' : '') +
                   this.e(draft.note) + ' ' + this.V(draft.amount) + '</code>' };
  }
  return { toast: 'Đã lưu',
           text: this.recordEntry(m, draft.kind, draft.amount, draft.category, draft.note, draft.day),
           markup: this.replyMarkup || null };
};

/** Confirmation text shown under a Gemini draft, before the Lưu / Sửa / Huỷ buttons. */
Finbot.FinanceApp.prototype.draftText = function (draft, photo) {
  var meta = Finbot.Parsing.CATEGORIES[draft.category];
  var lux = draft.kind === 'expense' && Finbot.Parsing.isLuxury(draft.category, draft.amount, draft.note);
  var day = draft.day || this.clock().isoDate();
  var lines = [(photo ? '🧾 {{E}} đọc hoá đơn được như sau:' : '🤖 {{E}} hiểu khoản này như sau:'),
    (draft.kind === 'income' ? 'Thu' : 'Chi') + ': <b>' + this.V(draft.amount) + '</b>',
    meta[1] + ' ' + this.e(meta[0]) + ' • ' + this.e(draft.note) + (lux ? ' 💎 (xa xỉ)' : ''),
    '📅 ' + Finbot.fmtDMY(Finbot.parseIsoDate(day))];
  if (draft.merchant) lines.push('🏪 ' + this.e(draft.merchant));
  lines.push('{{U}} bấm <b>Lưu</b> để ghi, <b>Sửa</b> để gõ lại, hoặc <b>Huỷ</b> (nháp giữ trong 1 giờ).');
  return lines.join('\n');
};

Finbot.FinanceApp.prototype.cmd_start = function (m, args) {
  return [Finbot.START_TEXT.replace('{name}', this.e(m.name))];
};

Finbot.FinanceApp.prototype.cmd_help = function (m, args) {
  return [Finbot.HELP_TEXT];
};

Finbot.UNDO_CONFIRM_HOURS = 24;

Finbot.FinanceApp.prototype.cmd_undo = function (m, args) {
  var rows = this.store.listTx({
    household_id: m.household_id, user_id: m.user_id, imported: 0
  }).sort(function (a, b) { return b.id - a.id; });
  if (!rows.length) return ['📭 {{U}} chưa có khoản nào để xóa.'];
  var t = rows[0];
  var force = /^(ok|co|xacnhan|yes)$/i.test(Finbot.Parsing.norm(args || ''));
  var ageMs = this.clock().toUtcMs() - Finbot.parseIsoDateTime(t.ts).toUtcMs();
  var kind = { expense: 'chi', income: 'thu', biz_rev: 'doanh thu', biz_cost: 'chi phí KD' }[t.kind];
  var when = t.ts.slice(8, 10) + '/' + t.ts.slice(5, 7) + ' ' + t.ts.slice(11, 16);
  if (!force && ageMs > Finbot.UNDO_CONFIRM_HOURS * 3600000) {
    this.replyMarkup = {
      inline_keyboard: [[
        { text: '🗑️ Xác nhận xoá', callback_data: 't:u:' + t.id },
        { text: '❌ Thôi', callback_data: 't:x:' + t.id }
      ]]
    };
    return ['⚠️ Khoản gần nhất của {{u}} đã ghi từ <b>' + when + '</b>:\n' +
            '• ' + kind + ' <b>' + this.V(t.amount) + '</b> — ' + this.e(t.note) +
            '\n{{U}} bấm <b>Xác nhận xoá</b> (hoặc gõ <code>/undo ok</code>) nếu chắc chắn muốn xoá nhé.'];
  }
  this.store.deleteTx(t.id);
  this._notice(m, 'undo', t);
  var lines = ['🗑️ Đã xóa khoản ' + kind + ' ' + this.V(t.amount) + ' — ' + this.e(t.note) + ' (' + when + ')'];
  if (t.kind === 'expense') lines = lines.concat(this.budgetStatusLines(m.household_id));
  return [lines.join('\n')];
};

Finbot.FinanceApp.prototype._txLine = function (t, names, showDate, showName) {
  if (showDate === undefined) showDate = true;
  if (showName === undefined) showName = true;
  var sign = (t.kind === 'income' || t.kind === 'biz_rev') ? '+' : '-';
  var tag = (t.kind === 'biz_rev' || t.kind === 'biz_cost') ? '🏪 ' : '';
  var emoji = (t.kind === 'expense' || t.kind === 'income')
    ? (Finbot.Parsing.CATEGORIES[t.category] || ['', '•', false])[1] : '';
  var when = showDate
    ? (t.ts.slice(8, 10) + '/' + t.ts.slice(5, 7) + ' ' + t.ts.slice(11, 16))
    : t.ts.slice(11, 16);
  var who = showName ? (' — ' + this.e(Finbot.FinanceApp.who(t, names))) : '';
  var icon = (tag + emoji).trim();
  return when + ' ' + icon + ' ' + sign + this.V(t.amount) + ' ' + this.e(t.note) + who;
};

Finbot.FinanceApp.prototype.cmd_recent = function (m, args) {
  var lim = 5;
  var a = (args || '').trim();
  if (a) {
    if (!/^\d+$/.test(a)) return ['✍️ Cú pháp: <code>/recent</code> hoặc <code>/recent 10</code> (tối đa 20 khoản).'];
    lim = Math.min(20, Math.max(1, parseInt(a, 10)));
  }
  var rows = this.store.listTx({ household_id: m.household_id }).sort(function (a, b) { return b.id - a.id; }).slice(0, lim);
  if (!rows.length) return ['📭 Chưa có khoản nào. {{U}} thử nhắn <code>ăn trưa 50k</code> nhé.'];
  var names = this.names(m.household_id);
  var self = this;
  return ['🕘 <b>' + rows.length + ' khoản gần nhất</b>\n' + rows.map(function (t) { return self._txLine(t, names); }).join('\n')];
};

/** Parse optional month argument: "", "truoc", "11", "11/2026", "2026-11". Returns {y, m, current} or null. */
Finbot.parseMonthArg = function (args, today) {
  var a = Finbot.Parsing.norm(args || '');
  if (!a || a === 'nay' || a === 'thang nay') return { y: today.y, m: today.m, current: true };
  if (a === 'truoc' || a === 'thang truoc') {
    var prev = today.add({ months: -1 });
    return { y: prev.y, m: prev.m, current: false };
  }
  var mOnly = /^(?:t|thang\s*)?(\d{1,2})$/.exec(a);
  if (mOnly) {
    var mo = parseInt(mOnly[1], 10);
    if (mo < 1 || mo > 12) return null;
    var yr = mo > today.m ? today.y - 1 : today.y;
    return { y: yr, m: mo, current: (yr === today.y && mo === today.m) };
  }
  var my = /^(\d{1,2})[\/\-](\d{2}|\d{4})$/.exec(a);
  if (my) {
    var m1 = parseInt(my[1], 10);
    var y1 = my[2].length === 2 ? 2000 + parseInt(my[2], 10) : parseInt(my[2], 10);
    if (m1 < 1 || m1 > 12) return null;
    return { y: y1, m: m1, current: (y1 === today.y && m1 === today.m) };
  }
  var ym = /^(\d{4})[\/\-](\d{1,2})$/.exec(a);
  if (ym) {
    var y2 = parseInt(ym[1], 10), m2 = parseInt(ym[2], 10);
    if (m2 < 1 || m2 > 12) return null;
    return { y: y2, m: m2, current: (y2 === today.y && m2 === today.m) };
  }
  return null;
};

Finbot.FinanceApp.prototype.cmd_tim = function (m, args) {
  var a = (args || '').trim();
  if (!a) return ['✍️ Cú pháp: <code>/tim grab</code> (tìm trong tháng này) hoặc <code>/tim all grab</code> (tìm cả sổ).'];
  var all = false;
  if (/^all\s+/i.test(a)) { all = true; a = a.replace(/^all\s+/i, '').trim(); }
  if (!a) return ['✍️ {{U}} nhập từ khoá cần tìm giúp {{e}}, ví dụ: <code>/tim cafe</code>.'];
  var needle = Finbot.Parsing.norm(a);
  var today = this.clock().date();
  var bounds = Finbot.monthBounds(today);
  var filter = { household_id: m.household_id };
  if (!all) { filter.d1 = bounds[0].isoDate(); filter.d2 = bounds[1].isoDate(); }
  var rows = this.store.listTx(filter).filter(function (r) {
    var catLabel = (Finbot.Parsing.CATEGORIES[r.category] || [''])[0];
    var hay = Finbot.Parsing.norm([r.note, r.brand, r.biz_category, r.item_key, catLabel].filter(Boolean).join(' '));
    return hay.indexOf(needle) >= 0;
  }).sort(function (x, y) { return y.id - x.id; });
  var scope = all ? 'toàn bộ sổ' : ('tháng ' + Finbot.fmtMY(today));
  if (!rows.length) return ['🔍 Không thấy khoản nào khớp “' + this.e(a) + '” trong ' + scope + '.'];
  var sumOut = 0, sumIn = 0;
  rows.forEach(function (r) {
    if (r.kind === 'income' || r.kind === 'biz_rev') sumIn += Number(r.amount);
    else sumOut += Number(r.amount);
  });
  var names = this.names(m.household_id);
  var self = this;
  var lines = ['🔍 <b>Kết quả “' + this.e(a) + '”</b> (' + scope + ': ' + rows.length + ' khoản)'];
  if (sumOut) lines.push('💸 Tổng chi: <b>' + this.V(sumOut) + '</b>');
  if (sumIn) lines.push('💵 Tổng thu: <b>' + this.V(sumIn) + '</b>');
  lines.push('');
  rows.slice(0, 15).forEach(function (t) { lines.push(self._txLine(t, names)); });
  if (rows.length > 15) lines.push('…và ' + (rows.length - 15) + ' khoản cũ hơn.');
  return [lines.join('\n')];
};

Finbot.FinanceApp.prototype._report = function (m, title, d1, d2, perPerson, listItems) {
  var hh = m.household_id;
  var rows = this.txs(hh, ['expense', 'income'], d1, d2);
  if (!rows.length) return [title + '\n📭 Chưa có khoản thu chi nào trong khoảng này.'];
  var names = this.names(hh);
  var inc = 0, exp = 0;
  rows.forEach(function (r) {
    if (r.kind === 'income') inc += r.amount;
    else exp += r.amount;
  });
  var lines = [title, '💵 Thu: ' + this.V(inc), '💸 Chi: ' + this.V(exp), '📈 Còn lại: ' + this.V(inc - exp)];
  var bycat = {}, luxCat = {}, appSelf = this;
  rows.forEach(function (r) {
    if (r.kind === 'expense') bycat[r.category] = (bycat[r.category] || 0) + r.amount;
    if (appSelf.isLux(r)) luxCat[r.category] = 1;
  });
  var cats = Object.keys(bycat);
  if (cats.length) {
    lines.push('\n<b>Chi theo danh mục</b>');
    cats.sort(function (a, b) { return bycat[b] - bycat[a]; });
    var self = this;
    cats.forEach(function (c) {
      var meta = Finbot.Parsing.CATEGORIES[c] || [c, '•', false];
      lines.push(meta[1] + ' ' + self.e(meta[0]) + ': ' + self.V(bycat[c]) + ' (' + Finbot.fmtPct(bycat[c], exp) + '%)' + ((meta[2] || luxCat[c]) ? ' 💎' : ''));
    });
  }
  if (perPerson || this.memberCount(hh) > 1) {
    var byp = {};
    rows.forEach(function (r) {
      var w = Finbot.FinanceApp.who(r, names);
      if (!byp[w]) byp[w] = [0, 0];
      byp[w][r.kind === 'income' ? 0 : 1] += r.amount;
    });
    var people = Object.keys(byp);
    if (perPerson || people.length > 1) {
      lines.push('\n<b>Theo người nhập</b>');
      people.sort(function (a, b) { return byp[b][1] - byp[a][1]; });
      var self2 = this;
      people.forEach(function (who) {
        lines.push('👤 ' + self2.e(who) + ': thu ' + self2.V(byp[who][0]) + ' • chi ' + self2.V(byp[who][1]));
      });
    }
  }
  if (listItems) {
    lines.push('\n<b>Chi tiết</b>');
    var shown = rows.slice(-30);
    if (rows.length > 30) lines.push('(30 khoản mới nhất / ' + rows.length + ')');
    var self3 = this;
    shown.forEach(function (t) { lines.push(self3._txLine(t, names, false)); });
  }
  return [lines.join('\n')];
};

Finbot.FinanceApp.prototype.cmd_today = function (m, args) {
  var d = this.clock().date();
  return this._report(m, '📅 <b>Hôm nay ' + Finbot.fmtDMY(d) + '</b>', d, d, false, true);
};

Finbot.FinanceApp.prototype.cmd_week = function (m, args) {
  var d = this.clock().date();
  var s = d.add({ days: -6 });
  var out = this._report(m, '🗓️ <b>7 ngày qua (' + Finbot.fmtDM(s) + ' – ' + Finbot.fmtDM(d) + ')</b>', s, d, false, false);
  if (!/khoảng này\.$/.test(out[0])) {
    var exp = this.sumKind(m.household_id, 'expense', s, d);
    out[0] += '\n\n📉 Trung bình chi mỗi ngày: ' + this.V(exp / 7);
  }
  return out;
};

Finbot.FinanceApp.prototype.cmd_month = function (m, args) {
  var today = this.clock().date();
  var spec = Finbot.parseMonthArg(args, today);
  if (!spec) return ['✍️ Cú pháp: <code>/month</code>, <code>/month 11</code>, <code>/month 11/2026</code> hoặc <code>/month truoc</code>.'];
  var ref = new Finbot.TzDate(spec.y, spec.m, 1);
  var bounds = Finbot.monthBounds(ref);
  var endDay = spec.current ? today : bounds[1];
  var out = this._report(m, '📆 <b>Tháng ' + Finbot.fmtMY(ref) + '</b>', bounds[0], endDay, true, false);
  if (spec.current) {
    var bl = this.budgetStatusLines(m.household_id);
    if (bl.length) out[0] += '\n\n' + bl.join('\n');
  }
  return out;
};

Finbot.FinanceApp.EXPENSE_CATS = null;
Finbot.FinanceApp.prototype.expenseCats = function () {
  if (!Finbot.FinanceApp.EXPENSE_CATS) {
    Finbot.FinanceApp.EXPENSE_CATS = Object.keys(Finbot.Parsing.CATEGORIES).filter(function (k) {
      return k !== 'luong' && k !== 'thuong' && k !== 'thu_khac';
    });
  }
  return Finbot.FinanceApp.EXPENSE_CATS;
};

Finbot.FinanceApp.prototype.matchCategory = function (text) {
  var n = Finbot.Parsing.norm(text);
  if (!n) return null;
  var cats = this.expenseCats(), i, k;
  for (i = 0; i < cats.length; i++) {
    k = cats[i];
    if (Finbot.Parsing.norm(Finbot.Parsing.CATEGORIES[k][0]) === n) return k;
  }
  for (i = 0; i < cats.length; i++) {
    k = cats[i];
    if (Finbot.Parsing.norm(Finbot.Parsing.CATEGORIES[k][0]).indexOf(n) === 0 && n.length >= 3) return k;
  }
  var c = Finbot.Parsing.categorize(text, false);
  return c !== 'khac' ? c : null;
};

Finbot.FinanceApp.prototype.catBudgets = function (hh) {
  return this.store.listCatBudgets(hh);
};

Finbot.FinanceApp.prototype.catBudgetLines = function (hh, only, justAdded) {
  var today = this.clock().date();
  var bounds = Finbot.monthBounds(today);
  var out = [];
  var rows = this.catBudgets(hh);
  for (var i = 0; i < rows.length; i++) {
    var c = rows[i].category, b = rows[i].amount;
    if (only && c !== only) continue;
    var label = (Finbot.Parsing.CATEGORIES[c] || [c])[0];
    var spent = this.store.sumKind ? this.store.listTx({
      household_id: hh, kind: 'expense', category: c,
      d1: bounds[0].isoDate(), d2: bounds[1].isoDate()
    }).reduce(function (s, r) { return s + Number(r.amount); }, 0) : 0;
    if (!b) {
      if (!only) out.push('• ' + this.e(label) + ': đã chi ' + this.V(spent) + ' (không giới hạn)');
      continue;
    }
    var u = Finbot.pct(spent, b);
    var line = '• ' + this.e(label) + ': ' + this.V(spent) + '/' + this.V(b) + ' (' + Math.round(u) + '%)';
    if (u >= 100) line += spent > b ? ' 🚨 vượt mức' : ' 🚨 hết hạn mức';
    else if (u >= 80) line += ' ⚠️ trên 80%';
    if (only && u < 80) continue;
    out.push(line);
  }
  return out;
};

Finbot.FinanceApp.prototype.cmd_budget = function (m, args) {
  var hh = m.household_id;
  var a = (args || '').trim();
  var clearWords = { xoa: 1, huy: 1, '0': 1, off: 1, bo: 1 };
  var S = Finbot.Schema;
  if (!a) {
    var b = this.budget(hh);
    var lines = b ? this.budgetStatusLines(hh) : ['💰 Chưa đặt ngân sách tổng. Ví dụ: <code>/budget 10tr</code>'];
    var cl = this.catBudgetLines(hh);
    if (cl.length) lines = lines.concat(['', '<b>Ngân sách theo danh mục</b>'], cl);
    lines.push('Đặt theo danh mục: <code>/budget ăn uống 5tr</code>');
    return [lines.join('\n')];
  }
  var words = a.split(/\s+/);
  var clear = !!clearWords[Finbot.Parsing.norm(words[words.length - 1])];
  var labelPart = clear ? words.slice(0, -1).join(' ') : null;
  var amt = null;
  if (!clear) {
    var am = Finbot.Parsing.pickAmount(a);
    if (am === null) return ['🤔 Số tiền chưa hợp lệ. Ví dụ: <code>/budget 10tr</code> hoặc <code>/budget ăn uống 5tr</code>'];
    labelPart = (a.slice(0, am.start) + ' ' + a.slice(am.end)).trim();
    amt = Finbot.Parsing.parseAmount(a.slice(am.start, am.end));
    if (amt === null) return ['🤔 Số tiền chưa hợp lệ. Ví dụ: <code>/budget 10tr</code> hoặc <code>/budget 8.000.000</code>'];
  }
  var cat = null;
  if (labelPart) {
    cat = this.matchCategory(labelPart);
    if (cat === null) {
      var opts = this.expenseCats().map(function (k) { return Finbot.Parsing.CATEGORIES[k][0].toLowerCase(); }).join(', ');
      return ['🤔 {{E}} không nhận ra danh mục “' + this.e(labelPart) + '”. Các danh mục: ' + this.e(opts)];
    }
  }
  if (cat === null) {
    if (clear) {
      this.store.clearBudget(hh);
      this._resetBudgetAlert(hh);
      this.store.upsertVisible(S.TAB_BUDGET, S.TOTAL_BUDGET_KEY, S.budgetRow(null, null));
      return ['🗑️ Đã bỏ ngân sách tháng.'];
    }
    this.store.setBudget(hh, amt);
    this._resetBudgetAlert(hh);
    this.store.upsertVisible(S.TAB_BUDGET, S.TOTAL_BUDGET_KEY, S.budgetRow(null, amt));
    return ['✅ Đã đặt ngân sách tháng: <b>' + this.V(amt) + '</b>\n' + this.budgetStatusLines(hh).join('\n')];
  }
  var label = Finbot.Parsing.CATEGORIES[cat][0];
  if (clear) {
    this.store.clearCatBudget(hh, cat);
    this.store.upsertVisible(S.TAB_BUDGET, S.categoryLabel(cat), S.budgetRow(cat, null));
    return ['🗑️ Đã bỏ ngân sách danh mục ' + this.e(label) + '.'];
  }
  this.store.setCatBudget(hh, cat, amt);
  this.store.upsertVisible(S.TAB_BUDGET, S.categoryLabel(cat), S.budgetRow(cat, amt));
  return ['✅ Đã đặt ngân sách ' + this.e(label) + ': <b>' + this.V(amt) + '</b>/tháng\n' + this.catBudgetLines(hh).join('\n')];
};

Finbot.FinanceApp.prototype.cmd_advise = function (m, args) {
  var hh = m.household_id;
  var today = this.clock().date();
  var bounds = Finbot.monthBounds(today);
  var inc = this.sumKind(hh, 'income', bounds[0], today);
  var exp = this.sumKind(hh, 'expense', bounds[0], today);
  if (inc === 0 && exp === 0) {
    return ['🧠 Tháng này chưa có dữ liệu để phân tích. {{U}} ghi vài khoản thu chi rồi gõ /advise lại nhé.'];
  }
  var tips = ['🧠 <b>Lời khuyên tài chính tháng ' + Finbot.fmtMY(today) + '</b> (dựa trên số liệu {{u}} đã ghi)'];
  if (inc > 0) {
    var rate = Finbot.pct(inc - exp, inc);
    tips.push('\n📊 Tỷ lệ tiết kiệm: <b>' + Math.round(rate) + '%</b> (thu ' + this.V(inc) + ', chi ' + this.V(exp) + ')');
    if (rate < 0) tips.push('🚨 Chi đang vượt thu. Ưu tiên cắt khoản không thiết yếu và tránh vay tiêu dùng.');
    else if (rate < 10) tips.push('⚠️ Tiết kiệm dưới 10% thu nhập — khá mỏng. Thử đặt mục tiêu tối thiểu 10–20%.');
    else if (rate < 20) tips.push('👍 Tiết kiệm 10–20% — ổn. Nếu được, nâng dần lên 20% (quy tắc 50/30/20).');
    else tips.push('🌟 Tiết kiệm từ 20% trở lên — rất tốt, duy trì nhé.');
  } else {
    tips.push('\nℹ️ Tháng này chưa ghi khoản thu nào nên chưa tính được tỷ lệ tiết kiệm ' +
              '(ghi thu nhập bằng <code>lương +15tr</code>).');
  }
  var rows = this.txs(hh, ['expense'], bounds[0], today);
  if (rows.length) {
    var bycat = {};
    rows.forEach(function (r) { bycat[r.category] = (bycat[r.category] || 0) + r.amount; });
    var top = Object.keys(bycat).map(function (c) { return [c, bycat[c]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3);
    var self = this;
    tips.push('\n🏷️ Chi nhiều nhất: ' + top.map(function (p) {
      return self.e((Finbot.Parsing.CATEGORIES[p[0]] || [p[0]])[0]) + ' ' + Finbot.fmtPct(p[1], exp) + '%';
    }).join(', '));
    if (Finbot.pct(top[0][1], exp) > 40 && Object.keys(bycat).length > 1) {
      tips.push('• ' + this.e((Finbot.Parsing.CATEGORIES[top[0][0]] || [top[0][0]])[0]) + ' chiếm hơn 40% tổng chi — xem lại khoản này trước.');
    }
    var lux = 0, self2 = this;
    rows.forEach(function (r) { if (self2.isLux(r)) lux += r.amount; });
    var lp = Finbot.pct(lux, exp);
    if (lp > 30) tips.push('• Chi xa xỉ chiếm ' + Math.round(lp) + '% — cao. Gõ /xaxi để xem chi tiết.');
    else if (lp > 15) tips.push('• Chi xa xỉ chiếm ' + Math.round(lp) + '% — chấp nhận được nhưng nên để mắt.');
    var days = today.d;
    var dim = Finbot.monthRange(today.y, today.m);
    var proj = exp / days * dim;
    tips.push('\n📈 Trung bình ' + this.V(exp / days) + '/ngày → dự kiến cả tháng khoảng ' + this.V(proj) + '.');
    var b = this.budget(hh);
    if (b) {
      if (proj > b) {
        tips.push('⚠️ Với nhịp này sẽ vượt ngân sách ' + this.V(b) + ' khoảng ' + this.V(proj - b) + '. ' +
                  'Để kịp, mỗi ngày còn lại nên chi tối đa ' + this.V(Math.max(b - exp, 0) / Math.max(dim - days, 1)) + '.');
      } else {
        tips.push('✅ Nhịp chi hiện tại nằm trong ngân sách ' + this.V(b) + '.');
      }
    } else if (inc > 0) {
      tips.push('💡 Chưa có ngân sách. Theo quy tắc 50/30/20, với thu ' + this.V(inc) + ' có thể đặt ' +
                '<code>/budget ' + Math.round(inc * 0.8) + '</code> (80% thu nhập) và để dành 20%.');
    } else {
      tips.push('💡 {{U}} đặt ngân sách tháng bằng /budget để {{e}} cảnh báo khi chi gần chạm mức nhé.');
    }
  }
  var prevMonthLast = bounds[0].add({ days: -1 });
  var pfpl = Finbot.monthBounds(prevMonthLast);
  var prev = this.sumKind(hh, 'expense', pfpl[0], pfpl[1]);
  if (prev && exp) {
    var prevSameEnd = pfpl[0].add({ days: Math.min(today.d, pfpl[1].d) - 1 });
    var prevSame = this.sumKind(hh, 'expense', pfpl[0], prevSameEnd);
    if (prevSame) {
      var ch = Finbot.pct(exp - prevSame, prevSame);
      tips.push('↕️ So với cùng kỳ tháng trước: ' + (ch >= 0 ? 'tăng' : 'giảm') + ' ' + Math.round(Math.abs(ch)) + '%.');
    }
  }
  tips.push('\n<i>Lời khuyên tự động từ số liệu của {{u}}, không phải tư vấn đầu tư.</i>');
  return [tips.join('\n')];
};

Finbot.FinanceApp.prototype.cmd_xaxi = function (m, args) {
  var hh = m.household_id;
  var today = this.clock().date();
  var bounds = Finbot.monthBounds(today);
  var rows = this.txs(hh, ['expense'], bounds[0], today);
  var total = 0;
  rows.forEach(function (r) { total += r.amount; });
  var self = this;
  var luxRows = rows.filter(function (r) { return self.isLux(r); });
  if (!luxRows.length) return ['💎 Tháng ' + Finbot.fmtMY(today) + ' chưa có khoản chi xa xỉ nào. Tuyệt vời! 👏'];
  var lux = 0;
  luxRows.forEach(function (r) { lux += r.amount; });
  var lines = ['💎 <b>Chi tiêu xa xỉ tháng ' + Finbot.fmtMY(today) + '</b>',
               'Tổng: <b>' + this.V(lux) + '</b> = ' + Finbot.fmtPct(lux, total) + '% tổng chi (' + this.V(total) + ')', ''];
  var bycat = {};
  luxRows.forEach(function (r) { bycat[r.category] = (bycat[r.category] || 0) + r.amount; });
  Object.keys(bycat).sort(function (a, b) { return bycat[b] - bycat[a]; }).forEach(function (c) {
    var meta = Finbot.Parsing.CATEGORIES[c] || [c, '•', true];
    var n = luxRows.filter(function (r) { return r.category === c; }).length;
    lines.push(meta[1] + ' ' + self.e(meta[0]) + ': ' + self.V(bycat[c]) + ' (' + n + ' lần)');
  });
  var names = this.names(hh);
  lines.push('\n<b>Khoản lớn nhất</b>');
  luxRows.sort(function (a, b) { return b.amount - a.amount; }).slice(0, 5).forEach(function (r) {
    lines.push(self._txLine(r, names));
  });
  var cut = lux * 0.3;
  lines.push('\n✂️ Nếu cắt 30% nhóm này: tiết kiệm ~' + this.V(cut) + '/tháng ≈ ' + this.V(cut * 12) + '/năm.');
  return [lines.join('\n')];
};

Finbot.FinanceApp.prototype.bizRows = function (hh) {
  return this.store.listTx({ household_id: hh, kinds: ['biz_rev', 'biz_cost'] });
};

Finbot.FinanceApp.prototype.bizItems = function (hh) {
  return Finbot.Profit.compute(this.bizRows(hh));
};

/** "Loại hàng" of a stock item: the one its first purchase recorded, else guessed from its name. */
Finbot.itemTypeOfItem = function (item) {
  return item.type || Finbot.Schema.itemTypeOf(item.name || '') || null;
};

Finbot.FinanceApp.prototype._biz = function (m, args, kind) {
  var sale = kind === 'biz_rev';
  var usage = sale ? '/ban 3tr7 Huawei watch fit 5 pro' : '/von 3tr4 Huawei watch fit 5 pro';
  if (!args) return ['✍️ Cú pháp: <code>' + usage + '</code>'];
  var prepared = Finbot.Parsing.numberWordsToDigits(String(args).normalize('NFC')).trim();
  var d;
  try {
    d = Finbot.Parsing.extractDay(prepared, this.clock().date());
  } catch (pe) {
    if (!pe || !pe.code || !Finbot.PARSE_ERROR_TEXT[pe.code]) throw pe;
    return [Finbot.PARSE_ERROR_TEXT[pe.code].replace('{detail}', this.e(pe.detail))];
  }
  var cleanArgs = d.text;
  var codeRe = new RegExp(Finbot.ITEM_CODE_RE.source, 'g');
  var codeM = codeRe.exec(cleanArgs);
  var text = codeM ? cleanArgs.replace(new RegExp(Finbot.ITEM_CODE_RE.source, 'g'), ' ') : cleanArgs;
  var a = Finbot.Parsing.pickAmount(text);
  if (a === null) return ['🤔 {{E}} chưa thấy số tiền. Ví dụ: <code>' + usage + '</code>'];
  if (a.value <= 0) return ['🤔 Số tiền phải lớn hơn 0 {{u}} nhé.'];
  if (a.value > Finbot.Parsing.MAX_AMOUNT) return ['🤔 Số tiền quá lớn (tối đa ' + this.V(Finbot.Parsing.MAX_AMOUNT) + ').'];
  var note = Finbot.Parsing.noteAround(text, a);
  var pq = Finbot.parseQty(note);
  var qty = pq[0], sellAll = pq[1];
  var items = this.bizItems(m.household_id)[0];
  var code = codeM ? Finbot.itemCode(parseInt(codeM[1], 10)) : null;
  var item = code ? (items[code] || null) : null;
  if (code && item === null) return ['🤔 Không có món <b>' + code + '</b>. Gõ /ton để xem mã các món đang tồn.'];
  if (sale) return this._recordSale(m, a.value, note, qty, sellAll, items, item, d.day);
  return this._recordCost(m, a.value, note, qty, item, d.day);
};

Finbot.FinanceApp.prototype._recordCost = function (m, amount, note, qty, item, day) {
  var when = day && day !== this.clock().isoDate() ? ' (ngày ' + Finbot.fmtDMY(Finbot.parseIsoDate(day)) + ')' : '';
  if (item !== null) {
    note = note || ('Chi phí thêm cho ' + item.key);
    var biz = { biz_category: item.sector, brand: item.brand, item_type: Finbot.itemTypeOfItem(item), item_key: item.key, qty: qty };
    this.addTx(m, 'biz_cost', amount, 'von', note.slice(0, 200), biz, day);
    var it = this.bizItems(m.household_id)[0][item.key];
    return ['✅ Đã cộng ' + this.V(amount) + when + ' vào giá vốn món <b>' + it.key + '</b> — ' + this.e(note) + '\n' +
            '📦 ' + this.e(it.name) + ': giá vốn ' + this.V(it.cost) + ' • còn ' + Finbot.Profit.remaining(it) + '/' + Math.max(1, it.qty) + '\n' +
            '↩️ Ghi nhầm? Gõ /undo'];
  }
  note = note || 'Nhập hàng';
  var det = Finbot.Schema.bizDetails(note, this.brands);
  var biz2 = { biz_category: det[0], brand: det[1], item_type: det[2], item_key: Finbot.NEW_ITEM, qty: qty || 1 };
  var row = this.addTx(m, 'biz_cost', amount, 'von', note.slice(0, 200), biz2, day);
  var tag = [det[1], det[0]].filter(Boolean).join(' • ');
  return ['✅ Đã nhập món <b>' + row.item_key + '</b>: ' + this.e(note) + ' — ' + this.V(amount) + when +
          (row.qty > 1 ? ' (SL ' + row.qty + ')' : '') +
          (tag ? '\n🏷️ ' + this.e(tag) : '') +
          '\n💡 Khi bán: <code>/ban [giá] ' + row.item_key + '</code> (hoặc gõ tên món, {{e}} tự nhận)\n' +
          '↩️ Ghi nhầm? Gõ /undo'];
};

Finbot.FinanceApp.prototype._recordSale = function (m, amount, note, qty, sellAll, items, item, day) {
  note = note || 'Bán hàng';
  var when = day && day !== this.clock().isoDate() ? ' (ngày ' + Finbot.fmtDMY(Finbot.parseIsoDate(day)) + ')' : '';
  var hint = '';
  if (item === null) {
    var matched = Finbot.matchItem(items, note);
    item = matched[0];
    var cands = matched[1];
    if (item === null) {
      hint = '\n⚠️ Chưa xác định được bán món nào nên khoản này <b>chưa tính lãi</b>. ' +
             'Gõ <code>/gan MÃ</code> để gắn' +
             (cands.length ? (': ' + cands.slice(0, 5).map(function (c) {
               return '<b>' + c.key + '</b> ' + Finbot.escapeHtml(c.name.slice(0, 40));
             }).join(', ')) : ' (xem mã ở /ton)') + '.';
    }
  }
  var biz;
  if (item !== null) {
    var left = Finbot.Profit.remaining(item);
    if (left === 0) return ['🤔 Món <b>' + item.key + '</b> đã bán hết rồi. Gõ /ton để xem hàng còn tồn.'];
    qty = sellAll ? left : (qty || 1);
    if (qty > left) return ['🤔 Món <b>' + item.key + '</b> chỉ còn ' + left + ' — không bán ' + qty + ' được.'];
    biz = { biz_category: item.sector, brand: item.brand, item_type: Finbot.itemTypeOfItem(item), item_key: item.key, qty: qty };
  } else {
    var det = Finbot.Schema.bizDetails(note, this.brands);
    biz = { biz_category: det[0], brand: det[1], item_type: det[2], item_key: null, qty: qty };
  }
  var row = this.addTx(m, 'biz_rev', amount, 'ban_hang', note.slice(0, 200), biz, day);
  var lines = ['✅ Đã ghi bán ' + this.V(amount) + when + ' — ' + this.e(note)];
  if (item !== null) {
    var pack = this.bizItems(m.household_id);
    var it = pack[0][item.key], cogs = pack[1][row.sheet_id];
    lines.push('📦 Món <b>' + it.key + '</b> ' + this.e(it.name.slice(0, 60)) + ' • ' + it.status +
               ' (' + it.sold + '/' + Math.max(1, it.qty) + ')');
    lines.push('💰 Giá vốn phần bán ' + this.V(cogs) + ' → lãi <b>' + this.V(amount - cogs) + '</b>');
  }
  if (hint) lines.push(hint.trim());
  lines.push('↩️ Ghi nhầm? Gõ /undo');
  return [lines.filter(Boolean).join('\n')];
};

Finbot.FinanceApp.prototype.cmd_ban = function (m, args) { return this._biz(m, args, 'biz_rev'); };
Finbot.FinanceApp.prototype.cmd_von = function (m, args) { return this._biz(m, args, 'biz_cost'); };

Finbot.FinanceApp.prototype.cmd_gan = function (m, args) {
  var codeM = new RegExp('^' + Finbot.ITEM_CODE_RE.source + '$').exec((args || '').trim());
  if (!codeM) return ['✍️ Cú pháp: <code>/gan M1005</code> (gắn khoản bán gần nhất chưa có mã món).'];
  var code = Finbot.itemCode(parseInt(codeM[1], 10));
  var hh = m.household_id;
  var last = this.store.listTx({ household_id: hh, user_id: m.user_id, kind: 'biz_rev', item_key: '' })
    .sort(function (a, b) { return b.id - a.id; });
  if (!last.length) return ['📭 Không có khoản bán nào đang chờ gắn mã món.'];
  var items = this.bizItems(hh)[0];
  var it = items[code];
  if (!it) return ['🤔 Không có món <b>' + code + '</b>. Gõ /ton để xem mã các món.'];
  var t = last[0];
  var qty = Finbot.Profit.rowQty(t);
  if (qty > Finbot.Profit.remaining(it)) {
    return ['🤔 Món <b>' + code + '</b> chỉ còn ' + Finbot.Profit.remaining(it) + ' — khoản bán này là ' + qty + '.'];
  }
  t = this.store.updateTx(t.id, { item_key: code, qty: qty, brand: it.brand, biz_category: it.sector, item_type: Finbot.itemTypeOfItem(it) });
  var pack = this.bizItems(hh);
  var cogs = pack[1][t.sheet_id];
  return ['🔗 Đã gắn khoản bán ' + this.V(t.amount) + ' (' + this.e(t.note) + ') vào món <b>' + code + '</b> ' +
          this.e(pack[0][code].name.slice(0, 60)) + '\n💰 Giá vốn phần bán ' + this.V(cogs) +
          ' → lãi <b>' + this.V(t.amount - cogs) + '</b> • ' + pack[0][code].status];
};

Finbot.STALE_STOCK_DAYS = 60;

Finbot.FinanceApp.prototype.cmd_ton = function (m, args) {
  var items = this.bizItems(m.household_id)[0];
  var stock = Object.keys(items).map(function (k) { return items[k]; }).filter(function (it) {
    return it.status !== Finbot.Profit.SOLD;
  });
  if (!stock.length) return ['📦 Không còn hàng tồn. Nhập món mới bằng /von.'];
  var todayIso = this.clock().date().isoDate();
  var inv = 0, staleCount = 0;
  stock.forEach(function (it) {
    inv += it.inventory;
    if (Finbot.daysBetween(it.buy_day, todayIso) >= Finbot.STALE_STOCK_DAYS) staleCount++;
  });
  var lines = ['📦 <b>Hàng tồn: ' + stock.length + ' món • vốn đang nằm ' + this.V(inv) + '</b>'];
  if (staleCount) lines.push('⏳ Có ' + staleCount + ' món tồn từ ' + Finbot.STALE_STOCK_DAYS + ' ngày trở lên.');
  stock.sort(function (a, b) {
    if (a.buy_day < b.buy_day) return -1;
    if (a.buy_day > b.buy_day) return 1;
    return a.key < b.key ? -1 : (a.key > b.key ? 1 : 0);
  });
  var self = this;
  stock.forEach(function (it) {
    var brand = it.brand ? (self.e(it.brand) + ' • ') : '';
    var age = Math.max(0, Finbot.daysBetween(it.buy_day, todayIso));
    var ageTag = ' • tồn ' + age + ' ngày' + (age >= Finbot.STALE_STOCK_DAYS ? ' ⏳' : '');
    lines.push('<b>' + it.key + '</b> ' + brand + self.e(it.name.slice(0, 50)) + ' — còn ' +
               Finbot.Profit.remaining(it) + '/' + Math.max(1, it.qty) + ' • vốn ' + self.V(it.inventory) + ageTag);
  });
  lines.push('\nXem chi tiết 1 món: <code>/mon MÃ</code>');
  return [lines.join('\n')];
};

Finbot.FinanceApp.prototype.cmd_mon = function (m, args) {
  var raw = (args || '').trim();
  if (!raw) return ['✍️ Cú pháp: <code>/mon M1005</code> (xem chi tiết vốn, bán và lãi của 1 mã món).'];
  var mt = /^[Mm]?(\d{1,9})$/.exec(raw);
  if (!mt) return ['✍️ Mã món dạng <code>M1005</code>. Gõ /ton để xem danh sách mã món.'];
  var code = Finbot.itemCode(parseInt(mt[1], 10));
  var rows = this.bizRows(m.household_id);
  var pack = Finbot.Profit.compute(rows);
  var it = pack[0][code], saleCogs = pack[1];
  if (!it) return ['🤔 Không tìm thấy món <b>' + code + '</b>. Gõ /ton để xem hàng tồn.'];
  var todayIso = this.clock().date().isoDate();
  var age = Math.max(0, Finbot.daysBetween(it.buy_day, todayIso));
  var tag = [it.brand, it.sector, it.type].filter(Boolean).join(' • ');
  var lines = [
    '📦 <b>' + it.key + ' — ' + this.e(it.name) + '</b>',
    tag ? ('🏷️ ' + this.e(tag)) : '',
    '📌 Trạng thái: <b>' + it.status + '</b> (đã bán ' + it.sold + '/' + Math.max(1, it.qty) + ', còn ' + Finbot.Profit.remaining(it) + ')',
    '📅 Ngày nhập: ' + Finbot.fmtDMY(Finbot.parseIsoDate(it.buy_day)) + (it.status !== Finbot.Profit.SOLD ? (' (tồn ' + age + ' ngày' + (age >= Finbot.STALE_STOCK_DAYS ? ' ⏳' : '') + ')') : ''),
    '🧾 Tổng vốn: ' + this.V(it.cost) + ' • Vốn còn tồn: ' + this.V(it.inventory)
  ];
  if (it.sold > 0) {
    lines.push('💵 Doanh thu: ' + this.V(it.revenue) + ' • Giá vốn đã bán: ' + this.V(it.cogs));
    lines.push((it.profit >= 0 ? '📈' : '📉') + ' Lãi thực: <b>' + this.V(it.profit) + '</b> (' + Finbot.fmtPct(it.profit, it.revenue) + '%)');
  }
  var related = rows.filter(function (r) { return Finbot.Profit.rowKey(r) === code; }).sort(function (a, b) {
    return a.day < b.day ? -1 : (a.day > b.day ? 1 : a.id - b.id);
  });
  var self = this;
  if (related.length) {
    lines.push('\n<b>Lịch sử giao dịch</b>');
    related.forEach(function (r) {
      var d = Finbot.fmtDM(Finbot.parseIsoDate(r.day));
      if (r.kind === 'biz_cost') {
        lines.push('• ' + d + ' Nhập/vốn -' + self.V(r.amount) + ' — ' + self.e(r.note));
      } else {
        var c = saleCogs[r.sheet_id] || 0;
        lines.push('• ' + d + ' Bán +' + self.V(r.amount) + ' (lãi ' + self.V(r.amount - c) + ') — ' + self.e(r.note));
      }
    });
  }
  return [lines.filter(Boolean).join('\n')];
};

Finbot.FinanceApp.prototype._bizReport = function (m, title, d1, d2, listItems) {
  var hh = m.household_id;
  var rows = this.bizRows(hh);
  if (!rows.length) {
    return [title + '\n📭 Chưa có giao dịch kinh doanh nào. Nhập hàng bằng /von, bán bằng /ban nhé.'];
  }
  var s = Finbot.Profit.periodSummary(rows, d1.isoDate(), d2.isoDate());
  var lines = [title,
    '💵 Doanh thu hàng đã bán: ' + this.V(s.revenue) + ' (' + s.sold_units + ' món)',
    '🧾 Giá vốn hàng đã bán: ' + this.V(s.cogs),
    (s.profit >= 0 ? '📈' : '📉') + ' Lợi nhuận thực: <b>' + this.V(s.profit) + '</b>'];
  if (s.revenue) lines.push('📊 Biên lợi nhuận: ' + Finbot.fmtPct(s.profit, s.revenue) + '%');
  lines.push('🛒 Vốn nhập mới: ' + this.V(s.new_capital));
  lines.push('📦 Tồn kho (vốn còn nằm trong hàng, không phải lỗ): ' + this.V(s.inventory));
  if (s.unmatched_count) {
    lines.push('⚠️ ' + s.unmatched_count + ' khoản bán (' + this.V(s.unmatched_revenue) + ') chưa gắn mã món nên chưa tính lãi — dùng /gan.');
  }
  var names = this.names(hh);
  var d1s = d1.isoDate(), d2s = d2.isoDate();
  var period = rows.filter(function (r) { return r.day >= d1s && r.day <= d2s; });
  var self = this;
  if (listItems && period.length) {
    lines.push('\n<b>Chi tiết</b>');
    period.sort(function (a, b) {
      if (a.ts < b.ts) return -1;
      if (a.ts > b.ts) return 1;
      return a.id - b.id;
    });
    period.slice(-30).forEach(function (t) { lines.push(self._txLine(t, names, false)); });
  } else if (!listItems && this.memberCount(hh) > 1 && period.length) {
    var byp = {};
    period.forEach(function (r) {
      var w = Finbot.FinanceApp.who(r, names);
      if (!byp[w]) byp[w] = [0, 0];
      byp[w][r.kind === 'biz_rev' ? 0 : 1] += r.amount;
    });
    lines.push('\n<b>Theo người nhập</b>');
    Object.keys(byp).forEach(function (who) {
      lines.push('👤 ' + self.e(who) + ': bán ' + self.V(byp[who][0]) + ' • nhập ' + self.V(byp[who][1]));
    });
  }
  return [lines.join('\n')];
};

Finbot.FinanceApp.prototype.cmd_kd = function (m, args) {
  var d = this.clock().date();
  return this._bizReport(m, '🏪 <b>Kinh doanh hôm nay ' + Finbot.fmtDMY(d) + '</b>', d, d, true);
};

Finbot.FinanceApp.prototype.cmd_kdthang = function (m, args) {
  var today = this.clock().date();
  var spec = Finbot.parseMonthArg(args, today);
  if (!spec) return ['✍️ Cú pháp: <code>/kdthang</code>, <code>/kdthang 11</code>, <code>/kdthang 11/2026</code> hoặc <code>/kdthang truoc</code>.'];
  var ref = new Finbot.TzDate(spec.y, spec.m, 1);
  var bounds = Finbot.monthBounds(ref);
  var endDay = spec.current ? today : bounds[1];
  return this._bizReport(m, '🏪 <b>Kinh doanh tháng ' + Finbot.fmtMY(ref) + '</b>', bounds[0], endDay, false);
};

Finbot.FinanceApp.prototype.cmd_thuonghieu = function (m, args) {
  args = (args || '').trim();
  var idx = args.indexOf(' ');
  var head = idx < 0 ? args : args.slice(0, idx);
  var rest = idx < 0 ? '' : args.slice(idx + 1);
  var verb = Finbot.Parsing.norm(head);
  if (!args) {
    var st = this.brands.stats();
    var total = 0;
    Object.keys(st).forEach(function (k) { total += st[k]; });
    var lines = ['🏷️ <b>Từ điển thương hiệu: ' + total + ' thương hiệu</b>'];
    Object.keys(st).sort(function (a, b) { return st[b] - st[a]; }).forEach(function (sec) {
      lines.push('• ' + Finbot.escapeHtml(sec) + ': ' + st[sec]);
    });
    lines.push('\nTra: <code>/thuonghieu bhx</code>\n' +
               'Thêm: <code>/thuonghieu them bhx = Bách Hoá Xanh | Tiêu dùng &amp; bán lẻ | Siêu thị</code>\n' +
               '(thương hiệu đã có thì chỉ cần <code>/thuonghieu them tên tắt = Tên thương hiệu</code>)\n' +
               'Xóa: <code>/thuonghieu xoa bhx</code>\n' +
               'Ngành hàng: ' + this.e(Finbot.Brands.SECTORS.concat([Finbot.Brands.OTHER_SECTOR]).join(', ')));
    return [lines.join('\n')];
  }
  if (verb === 'them' || verb === 'add') return this._brandAdd(rest);
  if (verb === 'xoa' || verb === 'del') {
    if (!rest.trim()) return ['✍️ Cú pháp: <code>/thuonghieu xoa bhx</code>'];
    var ok = this.brands.remove(rest);
    return [ok ? ('🗑️ Đã xóa tên gọi “' + this.e(rest.trim()) + '”.')
               : ('🤔 Không có tên gọi “' + this.e(rest.trim()) + '”.')];
  }
  var b = this.brands.lookup(args) || this.brands.match(args);
  if (!b) {
    return ['🤔 Chưa có “' + this.e(args) + '” trong từ điển. Thêm bằng ' +
            '<code>/thuonghieu them tên = Thương hiệu | Ngành hàng</code>.'];
  }
  var cat = (Finbot.Parsing.CATEGORIES[b.spend_category] || ['—'])[0];
  return ['🏷️ <b>' + this.e(b.name) + '</b>\nNgành hàng: ' + this.e(b.sector) +
          (b.subsector ? (' • ' + this.e(b.subsector)) : '') +
          '\nDanh mục chi tiêu: ' + this.e(cat) +
          '\nTên gọi: ' + this.e(this.brands.aliasesOf(b.name).join(', '))];
};

Finbot.FinanceApp.prototype._brandAdd = function (rest) {
  var eq = rest.indexOf('=');
  var alias = eq < 0 ? rest : rest.slice(0, eq);
  var spec = eq < 0 ? '' : rest.slice(eq + 1);
  var parts = spec.split('|').map(function (p) { return p.trim(); });
  if (eq < 0 || !alias.trim() || !parts[0]) {
    return ['✍️ Cú pháp: <code>/thuonghieu them bhx = Bách Hoá Xanh | Tiêu dùng &amp; bán lẻ | Siêu thị</code>'];
  }
  var key = Finbot.Brands.normAlias(alias);
  if (key.length < 2 || /^\d+$/.test(key)) {
    return ['🤔 Tên gọi cần ít nhất 2 ký tự chữ/số và không phải chỉ toàn số.'];
  }
  var known = this.brands.byName(parts[0]);
  var name = known ? known.name : parts[0];
  var sector = (parts.length > 1 && parts[1]) ? Finbot.resolveSector(parts[1]) : (known ? known.sector : null);
  if (sector === null) {
    return ['🤔 Thương hiệu mới cần ngành hàng: ' +
            this.e(Finbot.Brands.SECTORS.concat([Finbot.Brands.OTHER_SECTOR]).join(', ')) + '.\nVí dụ: ' +
            '<code>/thuonghieu them abc = ABC Mart | Tiêu dùng &amp; bán lẻ | Siêu thị</code>'];
  }
  var sub = (parts.length > 2 && parts[2]) ? parts[2] : (known ? known.subsector : '');
  var cat = known ? known.spend_category : (sector === Finbot.Brands.RETAIL ? null : 'mua_sam');
  var old = this.brands.lookup(alias);
  this.brands.add(alias, name, sector, sub, cat);
  var note = (old && old.name !== name) ? (' (trước đây là ' + this.e(old.name) + ')') : '';
  return ['✅ “' + this.e(alias.trim()) + '” → <b>' + this.e(name) + '</b> • ' + this.e(sector) +
          (sub ? (' • ' + this.e(sub)) : '') + note];
};

Finbot.FinanceApp._monthlyDate = function (y, mth, dom) {
  return new Finbot.TzDate(y, mth, Math.min(dom, Finbot.monthRange(y, mth)));
};

Finbot.FinanceApp.prototype.nextOccurrence = function (rem, today) {
  if (rem.once_date) return Finbot.parseIsoDate(rem.once_date);
  var d = Finbot.FinanceApp._monthlyDate(today.y, today.m, rem.day_of_month);
  if (d.cmp(today) < 0 || (d.isoDate() === today.isoDate() && rem.last_sent === today.isoDate())) {
    var y = today.m === 12 ? today.y + 1 : today.y;
    var mth = today.m === 12 ? 1 : today.m + 1;
    d = Finbot.FinanceApp._monthlyDate(y, mth, rem.day_of_month);
  }
  return d;
};

Finbot.FinanceApp.prototype.cmd_nhac = function (m, args) {
  var hh = m.household_id;
  var parts = (args || '').trim() ? args.trim().split(/\s+/) : [];
  if (!parts.length) return this._listReminders(hh);
  if (['xoa', 'del', 'huy'].indexOf(Finbot.Parsing.norm(parts[0])) >= 0) {
    if (parts.length < 2 || !/^\d+$/.test(String(parts[1]).replace(/^#/, ''))) {
      return ['✍️ Cú pháp: <code>/nhac xoa 3</code> (số lấy từ danh sách /nhac)'];
    }
    var rid = parseInt(String(parts[1]).replace(/^#/, ''), 10);
    var rem = this.store.getReminder(rid);
    if (!rem || Number(rem.household_id) !== Number(hh) || Number(rem.active) !== 1) {
      return ['🤔 Không tìm thấy nhắc hẹn số ' + rid + '.'];
    }
    this.store.updateReminder(rid, { active: 0 });
    this._syncReminder(rid, false, false);
    return ['🗑️ Đã xóa nhắc hẹn số ' + rid + '.'];
  }
  var today = this.clock().date();
  var d0 = parts[0];
  var dom = null, once = null;
  if (/^\d{1,2}$/.test(d0)) {
    dom = parseInt(d0, 10);
    if (dom < 1 || dom > 31) return ['🤔 Ngày trong tháng phải từ 1 đến 31.'];
  } else {
    var mm = d0.match(/^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2}|\d{4}))?$/);
    if (!mm) {
      return ['✍️ Cú pháp: <code>/nhac 5 tiền nhà 5tr</code> (ngày 5 hằng tháng) hoặc ' +
              '<code>/nhac 20/11 đóng học 3tr</code> (một lần)'];
    }
    var dd = parseInt(mm[1], 10), mo = parseInt(mm[2], 10), yy = mm[3];
    var y = yy ? (yy.length === 2 ? 2000 + parseInt(yy, 10) : parseInt(yy, 10)) : today.y;
    try {
      if (mo < 1 || mo > 12 || dd < 1 || dd > Finbot.monthRange(y, mo)) throw new Error('bad');
      once = new Finbot.TzDate(y, mo, dd);
    } catch (ex) {
      return ['🤔 Ngày không hợp lệ.'];
    }
    if (once.cmp(today) < 0) {
      if (yy) return ['🤔 Ngày này đã qua rồi.'];
      try {
        if (dd > Finbot.monthRange(y + 1, mo)) throw new Error('bad');
        once = new Finbot.TzDate(y + 1, mo, dd);
      } catch (ex2) {
        return ['🤔 Ngày không hợp lệ.'];
      }
    }
  }
  var rest = parts.slice(1);
  var amount = null;
  var k, cand, amts, parsed;
  for (k = 2; k >= 1; k--) {
    if (rest.length >= k) {
      cand = rest.slice(rest.length - k).join(' ');
      amts = Finbot.Parsing.findAmounts(cand);
      parsed = Finbot.Parsing.parseAmount(cand);
      if (amts.length === 1 && amts[0].explicit && parsed) {
        amount = parsed;
        rest = rest.slice(0, rest.length - k);
        break;
      }
    }
  }
  var content = rest.join(' ').trim();
  if (!content) return ['🤔 Thiếu nội dung nhắc. Ví dụ: <code>/nhac 5 tiền nhà 5tr</code>'];
  content = content.slice(0, 200);
  var now = this.clock();
  var lastSent = null;
  if (dom && Finbot.FinanceApp._monthlyDate(today.y, today.m, dom).isoDate() === today.isoDate() && now.hour >= Finbot.REMINDER_HOUR) {
    lastSent = today.isoDate();
  }
  var sid = this.nextSheetId(Finbot.Schema.SPACE_REMINDER);
  var rec = this.store.insertReminder({
    household_id: hh,
    user_id: m.user_id,
    chat_id: m.chat_id || m.user_id,
    day_of_month: dom,
    once_date: once ? once.isoDate() : null,
    content: content,
    amount: amount,
    last_sent: lastSent,
    active: 1,
    created_at: now.iso(),
    sheet_id: sid
  });
  this._syncReminder(rec.id, true, true);
  var nxt = this.nextOccurrence(this.store.getReminder(rec.id), today);
  var rep = dom ? ('ngày ' + dom + ' hằng tháng') : ('ngày ' + Finbot.fmtDMY(once) + ' (một lần)');
  var amt = amount ? (' — ' + this.V(amount)) : '';
  var extra = '';
  if (once && once.isoDate() === today.isoDate() && now.hour >= Finbot.REMINDER_HOUR) {
    extra = '\n(Đã quá 8:00 hôm nay nên {{e}} sẽ nhắc {{u}} ngay trong ít phút.)';
  }
  return ['⏰ Đã thêm nhắc hẹn #' + rec.id + ': <b>' + this.e(content) + '</b>' + amt +
          '\n📅 ' + rep + ', lúc 8:00 sáng. Lần tới: ' + Finbot.fmtDMY(nxt) + '.' + extra +
          '\nXem danh sách: /nhac • Xóa: <code>/nhac xoa ' + rec.id + '</code>'];
};

Finbot.FinanceApp.prototype._syncReminder = function (rid, active, isNew) {
  var r = this.store.getReminder(rid);
  if (!r || r.sheet_id == null) return;
  var mem = this.store.getMember(r.user_id);
  var author = mem ? (mem.sheet_name || mem.name || '') : '';
  var row = Finbot.Schema.reminderRow(r, author, active);
  if (isNew) this.store.appendVisible(Finbot.Schema.TAB_REMINDER, row, r.sheet_id);
  else this.store.upsertVisible(Finbot.Schema.TAB_REMINDER, r.sheet_id, row);
};

Finbot.FinanceApp.prototype._listReminders = function (hh) {
  var rows = this.store.listReminders({ household_id: hh, active: 1 }).sort(function (a, b) { return a.id - b.id; });
  if (!rows.length) {
    return ['⏰ Chưa có nhắc hẹn nào.\nThêm: <code>/nhac 5 tiền nhà 5tr</code> (hằng tháng) hoặc ' +
            '<code>/nhac 20/11 đóng học 3tr</code> (một lần)'];
  }
  var today = this.clock().date();
  var lines = ['⏰ <b>Nhắc hẹn đang bật</b> (gửi lúc 8:00)'];
  var self = this;
  rows.forEach(function (r) {
    var rep = r.day_of_month ? ('ngày ' + r.day_of_month + ' hằng tháng') : 'một lần';
    var amt = r.amount ? (' — ' + self.V(r.amount)) : '';
    var nxt = self.nextOccurrence(r, today);
    lines.push('#' + r.id + ' ' + self.e(r.content) + amt + ' • ' + rep + ' • lần tới ' + Finbot.fmtDMY(nxt));
  });
  lines.push('Xóa: <code>/nhac xoa SỐ</code>');
  return [lines.join('\n')];
};

Finbot.FinanceApp.prototype.dueReminders = function () {
  var now = this.clock();
  if (now.hour < Finbot.REMINDER_HOUR) return [];
  var today = now.date();
  var todayS = today.isoDate();
  var out = [];
  var rows = this.store.listReminders({ active: 1 });
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (r.last_sent === todayS) continue;
    var due;
    if (r.once_date) due = r.once_date <= todayS;
    else due = Finbot.FinanceApp._monthlyDate(today.y, today.m, r.day_of_month).isoDate() === todayS;
    if (!due) continue;
    var amt = r.amount ? ('\n💵 Số tiền: <b>' + this.V(r.amount) + '</b>') : '';
    var text = '⏰ <b>Nhắc đóng tiền</b>: ' + this.e(r.content) + amt + '\n📅 Hôm nay ' + Finbot.fmtDMY(today);
    if (r.once_date && r.once_date < todayS) {
      text += ' (hẹn ngày ' + Finbot.fmtDM(Finbot.parseIsoDate(r.once_date)) + ', nhắc trễ)';
    }
    var exampleAmt = r.amount ? (' ' + this.V(r.amount).replace(/đ/g, '')) : ' 500k';
    text += '\nĐóng xong {{u}} nhớ ghi lại giúp {{e}} nhé, ví dụ: <code>' + this.e(r.content) + exampleAmt + '</code>';
    var chats = {};
    this.store.listMembers(r.household_id).forEach(function (x) {
      if (x.chat_id !== null && x.chat_id !== '' && x.chat_id !== undefined) chats[x.chat_id] = 1;
    });
    var chatIds = Object.keys(chats);
    if (!chatIds.length) chatIds = [r.chat_id];
    chatIds.map(Number).sort(function (a, b) { return a - b; }).forEach(function (c) {
      out.push([c, Finbot.personalize(text, c), r.id]);
    });
    if (r.once_date) {
      this.store.updateReminder(r.id, { last_sent: todayS, active: 0 });
      this._syncReminder(r.id, false, false);
    } else {
      this.store.updateReminder(r.id, { last_sent: todayS });
    }
  }
  return out;
};

Finbot.FinanceApp.prototype.cmd_themthanhvien = function (m, args) {
  if (m.role !== 'owner') return ['🔒 Chỉ chủ sổ mới tạo được mã mời.'];
  var code = Finbot.randomCode(8);
  var exp = this.clock().add({ hours: Finbot.INVITE_TTL_HOURS });
  this.store.insertInvite({
    code: code, household_id: m.household_id, created_by: m.user_id,
    expires_at: exp.iso(), used_by: null
  });
  return ['🔑 Mã mời: <code>' + code + '</code>\nNgười nhà mở bot @' + Finbot.botUsername() +
          ' và gửi:\n<code>/join ' + code + '</code>\n' +
          'Mã dùng 1 lần, còn hiệu lực ' + Finbot.INVITE_TTL_HOURS +
          ' giờ (đến ' + Finbot.pad2(exp.h) + ':' + Finbot.pad2(exp.min) + ' ngày ' + Finbot.fmtDMY(exp) + ').'];
};

Finbot.FinanceApp.prototype.cmd_join = function (userId, chatId, name, args, chatType) {
  var code = (args || '').trim().toUpperCase();
  if (!code) return ['✍️ Cú pháp: <code>/join MÃ_MỜI</code>'];
  var inv = this.store.getInvite(code);
  if (!inv || inv.used_by != null && inv.used_by !== '') {
    return ['❌ Mã mời không đúng hoặc đã được dùng.'];
  }
  if (Finbot.parseIsoDateTime(inv.expires_at).cmp(this.clock()) < 0) {
    return ['⌛ Mã mời đã hết hạn. Nhờ chủ sổ tạo mã mới bằng /themthanhvien nhé.'];
  }
  if (!this.store.updateInvite(code, { used_by: userId })) {
    return ['❌ Mã mời không đúng hoặc đã được dùng.'];
  }
  // re-read to detect race (used_by already set by someone else) — store.updateInvite overwrites;
  // single-threaded lock in doPost covers this in production.
  this.store.insertMember({
    user_id: userId, household_id: inv.household_id, name: name, role: 'member',
    chat_id: chatType === 'private' ? chatId : '',
    joined_at: this.clock().iso(), sheet_name: null
  });
  this._linkAliases(inv.household_id, userId, 'member');
  return ['🎉 Chào mừng ' + this.e(name) + ' đã vào sổ chung! Mọi khoản {{u}} ghi sẽ hiện tên {{u}} trong báo cáo.\n\n' +
          Finbot.START_TEXT.replace('{name}', this.e(name))];
};

Finbot.FinanceApp.prototype._linkAliases = function (hh, userId, role) {
  var al = this.store.listNameAliases(hh, role);
  if (!al.length) return;
  var label = al[0].label;
  this.store.updateMember(userId, { sheet_name: label });
  this.store.reassignImportedTx(hh, userId, label);
  this.store.deleteNameAlias(hh, label);
};

Finbot.FinanceApp.prototype.cmd_thanhvien = function (m, args) {
  var hh = m.household_id;
  var parts = (args || '').trim() ? args.trim().split(/\s+/) : [];
  if (parts.length && Finbot.Parsing.norm(parts[0]) === 'xoa') {
    if (m.role !== 'owner') return ['🔒 Chỉ chủ sổ mới xóa được thành viên.'];
    if (parts.length < 2 || !/^\d+$/.test(parts[1])) return ['✍️ Cú pháp: <code>/thanhvien xoa ID</code>'];
    var uid = parseInt(parts[1], 10);
    if (uid === Number(m.user_id)) return ['🤔 Chủ sổ không thể tự xóa mình.'];
    var n = this.store.deleteMember(uid, hh);
    return [n ? '🗑️ Đã xóa thành viên (dữ liệu đã ghi vẫn giữ).' : '🤔 Không tìm thấy thành viên này.'];
  }
  var rows = this.store.listMembers(hh).sort(function (a, b) {
    return String(a.joined_at).localeCompare(String(b.joined_at));
  });
  var lines = ['👨‍👩‍👧 <b>Thành viên sổ chung</b>'];
  var self = this;
  rows.forEach(function (r) {
    var renamed = r.sheet_name && r.sheet_name !== r.name;
    var alias = renamed ? (' — tên trên sheet: ' + self.e(r.sheet_name)) : '';
    lines.push((r.role === 'owner' ? '👑' : '👤') + ' ' + self.e(r.name) + ' (ID ' + r.user_id + ')' + alias);
  });
  if (m.role === 'owner') lines.push('Mời thêm: /themthanhvien • Xóa: <code>/thanhvien xoa ID</code>');
  return [lines.join('\n')];
};

/** Weekly summary (local, zero external API calls) for a household ending on `today`. */
Finbot.WEEKLY_SUMMARY_HOUR = 20; // Sunday 20:00

Finbot.FinanceApp.prototype.buildWeeklySummary = function (hh, today) {
  today = today || this.clock().date();
  var s1 = today.add({ days: -6 });
  var p1 = today.add({ days: -13 });
  var p2 = today.add({ days: -7 });
  var rows = this.txs(hh, ['expense', 'income'], s1, today);
  var inc = 0, exp = 0, lux = 0;
  var bycat = {};
  var self = this;
  rows.forEach(function (r) {
    if (r.kind === 'income') inc += Number(r.amount);
    else {
      exp += Number(r.amount);
      bycat[r.category] = (bycat[r.category] || 0) + Number(r.amount);
      if (self.isLux(r)) lux += Number(r.amount);
    }
  });
  var prevExp = this.sumKind(hh, 'expense', p1, p2);
  var lines = [
    '📊 <b>Tóm tắt tuần (' + Finbot.fmtDM(s1) + ' – ' + Finbot.fmtDM(today) + ')</b>',
    '💵 Thu: ' + this.V(inc) + ' • 💸 Chi: <b>' + this.V(exp) + '</b>'
  ];
  if (prevExp > 0) {
    var diff = Finbot.pct(exp - prevExp, prevExp);
    lines.push('↕️ So với tuần trước (' + this.V(prevExp) + '): ' + (diff >= 0 ? 'tăng' : 'giảm') + ' <b>' + Math.round(Math.abs(diff)) + '%</b>');
  }
  var top = Object.keys(bycat).map(function (c) { return [c, bycat[c]]; })
    .sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3);
  if (top.length) {
    lines.push('\n<b>Top chi tiêu tuần</b>');
    top.forEach(function (pair) {
      var meta = Finbot.Parsing.CATEGORIES[pair[0]] || [pair[0], '•'];
      lines.push(meta[1] + ' ' + self.e(meta[0]) + ': ' + self.V(pair[1]) + ' (' + Finbot.fmtPct(pair[1], exp) + '%)');
    });
  }
  if (exp > 0) {
    lines.push('💎 Xa xỉ tuần này: ' + this.V(lux) + ' (' + Finbot.fmtPct(lux, exp) + '% tổng chi)');
  } else {
    lines.push('📭 Tuần này chưa ghi khoản chi nào.');
  }
  var bounds = Finbot.monthBounds(today);
  var mExp = this.sumKind(hh, 'expense', bounds[0], today);
  var dim = Finbot.monthRange(today.y, today.m);
  var proj = mExp / today.d * dim;
  var b = this.budget(hh);
  if (b) {
    var pct = Math.round(Finbot.pct(mExp, b));
    lines.push('\n💰 Ngân sách tháng ' + Finbot.fmtMY(today) + ': ' + this.V(mExp) + '/' + this.V(b) + ' (' + pct + '%)');
    if (proj > b) {
      var leftDays = Math.max(dim - today.d, 1);
      lines.push('⚠️ Nhịp hiện tại dự kiến ' + this.V(proj) + ' (vượt ' + this.V(proj - b) + '). ' +
                 'Nên giữ dưới ' + this.V(Math.max(b - mExp, 0) / leftDays) + '/ngày cho phần còn lại của tháng.');
    } else {
      lines.push('✅ Nhịp chi tháng này đang trong hạn mức ' + this.V(b) + '.');
    }
  } else if (exp > 0) {
    lines.push('\n💡 Trung bình tuần này ' + this.V(exp / 7) + '/ngày. {{U}} có thể đặt /budget để {{e}} canh hạn mức tháng nhé.');
  }
  return lines.join('\n');
};

Finbot.FinanceApp.prototype.cmd_tongket = function (m, args) {
  return [this.buildWeeklySummary(m.household_id, this.clock().date())];
};

/** Returns [[chatId, text], ...] once per week on Sunday >= 20:00 for every household member. */
Finbot.FinanceApp.prototype.dueWeeklySummary = function () {
  var now = this.clock();
  if (now.dayOfWeek() !== 0 || now.hour < Finbot.WEEKLY_SUMMARY_HOUR) return [];
  var today = now.date();
  var todayS = today.isoDate();
  var out = [];
  var households = this.store.listHouseholds ? this.store.listHouseholds() : [];
  for (var i = 0; i < households.length; i++) {
    var hh = households[i].id;
    var key = 'weekly_sent:' + hh;
    var marker = 'd:' + todayS;
    if (this.store.getKv(key, '') === marker) continue;
    var members = this.store.listMembers(hh).filter(function (x) {
      return x.chat_id !== null && x.chat_id !== '' && x.chat_id !== undefined;
    });
    if (!members.length) continue;
    var text = this.buildWeeklySummary(hh, today);
    var chats = {};
    members.forEach(function (x) { chats[x.chat_id] = 1; });
    Object.keys(chats).map(Number).sort(function (a, b) { return a - b; }).forEach(function (c) {
      out.push([c, Finbot.personalize(text, c)]);
    });
    this.store.setKv(key, marker);
  }
  return out;
};

/* Vietnamese command aliases (keep existing commands working untouched). */
Finbot.FinanceApp.prototype.cmd_homnay = Finbot.FinanceApp.prototype.cmd_today;
Finbot.FinanceApp.prototype.cmd_tuan = Finbot.FinanceApp.prototype.cmd_week;
Finbot.FinanceApp.prototype.cmd_thang = Finbot.FinanceApp.prototype.cmd_month;
Finbot.FinanceApp.prototype.cmd_gannhat = Finbot.FinanceApp.prototype.cmd_recent;
Finbot.FinanceApp.prototype.cmd_ngansach = Finbot.FinanceApp.prototype.cmd_budget;
Finbot.FinanceApp.prototype.cmd_goiy = Finbot.FinanceApp.prototype.cmd_advise;
Finbot.FinanceApp.prototype.cmd_huongdan = Finbot.FinanceApp.prototype.cmd_help;
Finbot.FinanceApp.prototype.cmd_hoantac = Finbot.FinanceApp.prototype.cmd_undo;
