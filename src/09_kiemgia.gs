/**
 * Cảnh báo giá so với giá niêm yết (/kiemgia) (Minh, 14/12/2026).
 * Loads after 00..08: it extends Finbot objects defined there and wraps Webhook.tickReminders
 * instead of editing it. To switch the feature off, leave this file out of the build and deploy,
 * or type /kiemgia tat.
 *
 * The ledger is written after the money is paid, so the bot cannot stop a purchase. What it can do
 * is tell the member who entered a branded item, soon after, when the price paid is far from the
 * listed price, while a return is still possible:
 *  - "mua đắt": price per item > 120% of the lowest current selling price AND more than 100.000đ
 *    above it in total.
 *  - "rẻ bất thường": price per item < 20% of that price (Minh, 14/12: only far below, may be fake).
 *    Configurable with /kiemgia re 30, or off with /kiemgia re tat.
 * Never compared with a crossed-out "giá gốc". Google lookups need at least 2 official sellers,
 * or the brand's own site; a row of the ready-made table ("Bảng giá" tab) is trusted as one source.
 *
 * Price source (kv price_source:<household>):
 *  - 'bang' (default, Minh's choice 14/12/2026): visible tab "Bảng giá" in the ledger file, one row per
 *    product and size, each with its seller and source. No Google account or payment needed. A purchase
 *    whose note matches no row goes to the visible tab "Cần giá", which a scheduled job reads to find
 *    the price and add a row; the entry is compared again on the next ticks for 7 days.
 *  - 'google': Gemini with Google Search grounding. Uses ITS OWN key, Script Property PRICE_API_KEY,
 *    so the free key that reads entries (GEMINI_API_KEY) never becomes a paid key. Grounding is not
 *    on the free tier. Only the entry's note goes to Google, never the ledger.
 * Lookups run from the 10-minute trigger, never while an entry is being written: if a lookup fails
 * (402 when the prepaid balance is used up, 429, no key, anything), the entry is already saved and
 * the only effect is that no warning is sent.
 * Data: hidden tab _price_checks, created on first use.
 */
Finbot.HIDDEN.priceChecks = '_price_checks';
Finbot.HEADERS[Finbot.HIDDEN.priceChecks] = [
  'tx_sheet_id', 'household_id', 'user_id', 'note', 'amount', 'day', 'source', 'product', 'qty',
  'unit_paid', 'ref_price', 'ref_seller', 'ref_url', 'n_sources', 'ratio', 'verdict', 'reason',
  'checked_at', 'sent_at', 'tries', 'answer'
];
Finbot.INT_FIELDS.tx_sheet_id = 1;
Finbot.INT_FIELDS.tries = 1;
Finbot.DATETIME_FIELDS.checked_at = 1;
Finbot.DATETIME_FIELDS.sent_at = 1;

Finbot.PRICE = {
  MIN_AMOUNT: 300000,          // entries below this are not looked up
  HIGH_RATIO: 1.2,             // > 120% of the reference ...
  HIGH_GAP: 100000,            // ... and more than 100.000đ above it in total
  LOW_DEFAULT: 0.2,            // < 20% of the reference (Minh, 14/12/2026)
  MIN_SOURCES: 2,              // distinct official sellers for a Google lookup
  LOOKBACK_DAYS: 7,            // only fresh entries, while a return is still possible
  SINCE: '2026-12-12',         // entries before this day are not checked
  CACHE_DAYS: 7,               // one lookup per product per week
  MAX_LOOKUPS_PER_TICK: 3,
  MAX_TRIES: 3,
  RETRY_SECONDS: 3600,
  LAST_HOUR: 21,
  USD_VND_DEFAULT: 25694,      // NHNN central rate 9/12/2026; change with /kiemgia usd 26000
  TABLE: 'Bảng giá',
  // Từ khóa: alternatives split by ";", each matches when all its words are in the note (any order).
  // Số món mỗi giá: how many items the price buys (box of 4 heads = 4). Loại giá: "đúng mẫu", or
  // "thấp nhất của hãng" (cheapest item of a brand: only used to warn about a too-cheap price).
  TABLE_HEADERS: ['Từ khóa', 'Nhóm', 'Hãng', 'Mẫu', 'Quy cách', 'Số món mỗi giá', 'Giá bán thấp nhất',
                  'Loại giá', 'Nơi bán', 'Ngày cập nhật', 'Nguồn'],
  NEED: 'Cần giá',
  NEED_HEADERS: ['Mã khoản', 'Món', 'Giá đã trả', 'Số lượng', 'Ngày', 'Người nhập', 'Trạng thái', 'Ghi chú'],
  NEED_WAITING: 'chờ giá',
  // Categories that have a listed price. Food, drinks, rides, bills, debt and savings never do.
  CATS: ['mua_sam', 'lam_dep', 'khac', 'gia_dinh', 'suc_khoe', 'giai_tri', 'qua_tang'],
  // Official sellers in Vietnam. Shopee and Lazada count only for Mall/LazMall shops (model flag).
  SELLERS: ['cellphones.com.vn', 'thegioididong.com', 'dienmayxanh.com', 'fptshop.com.vn', 'hasaki.vn',
            'hoanghamobile.com', 'tiki.vn', 'shopee.vn', 'lazada.vn', 'nguyenkim.com', 'guardian.com.vn'],
  MARKETS: ['shopee.vn', 'lazada.vn', 'tiki.vn'],
  UNITS: ['cái', 'chiếc', 'hộp', 'tuýp', 'chai', 'lọ', 'đôi', 'bộ', 'gói', 'thùng', 'đầu', 'cuộn', 'túi',
          'cây', 'quyển', 'cuốn', 'lon', 'vỉ', 'miếng', 'set', 'món']
};

/* ---------- pure helpers (tested directly) ---------- */

Finbot.PriceCheck = (function () {
  var P = Finbot.PRICE;

  function norm(s) { return Finbot.Parsing.norm(s || ''); }

  /** Number of items in a note: "3 cái bàn chải", "8 tuýp sữa rửa mặt". Defaults to 1. */
  function qtyOf(note) {
    var units = P.UNITS.map(norm).join('|');
    var re = new RegExp('(?:^|\\s)(\\d{1,3})\\s*(?:' + units + ')(?=\\s|$|[,.;:+])');
    var m = re.exec(norm(note));
    var q = m ? parseInt(m[1], 10) : 1;
    return q >= 1 ? q : 1;
  }

  /** "https://www.cellphones.com.vn/x" or "CellphoneS.com.vn" -> "cellphones.com.vn". */
  function domainOf(s) {
    var d = String(s || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').split(/[\/?#:\s]/)[0];
    return d.replace(/^www\./, '').replace(/^m\./, '');
  }

  function onDomain(d, root) { return d === root || (d.length > root.length && d.slice(-root.length - 1) === '.' + root); }

  /** The brand's own site: the domain's first label is the brand ("dji.com", "ysl.com", "oralb.com.vn"). */
  function isBrandSite(d, brand) {
    var b = norm(brand).replace(/[^a-z0-9]/g, '');
    if (b.length < 2) return false;
    var label = d.split('.')[0].replace(/[^a-z0-9]/g, '');
    return label === b || (b.length >= 3 && label === b + 'official') || label === b + 'vn' || label === b + 'vietnam';
  }

  function officialSeller(d, brand) {
    for (var i = 0; i < P.SELLERS.length; i++) if (onDomain(d, P.SELLERS[i])) return true;
    return isBrandSite(d, brand);
  }

  /**
   * Decide from what was paid and the offers found.
   * input: { amount, qty, offers: [{ price (VND per item), seller, url, brand_site }], trusted (table) }
   * opts:  { low (ratio, 0 = off), high, gap, minSources }
   * Returns { verdict: 'dat'|'re'|'on'|'khong_ro', reason, unit_paid, ref, ratio, n_sources, offer }.
   */
  function judge(input, opts) {
    opts = opts || {};
    var low = opts.low === undefined ? P.LOW_DEFAULT : Number(opts.low);
    var high = opts.high || P.HIGH_RATIO;
    var gap = opts.gap === undefined ? P.HIGH_GAP : opts.gap;
    var minSources = opts.minSources || P.MIN_SOURCES;
    var qty = Number(input.qty) >= 1 ? Math.round(Number(input.qty)) : 1;
    var unit = Number(input.amount) / qty;
    var out = { verdict: 'khong_ro', reason: '', unit_paid: Math.round(unit), ref: null, ratio: null, n_sources: 0, offer: null };
    var offers = (input.offers || []).filter(function (o) { return o && Number(o.price) > 0; });
    var sellers = {};
    var brandSite = false;
    offers.forEach(function (o) {
      sellers[o.seller] = 1;
      if (o.brand_site) brandSite = true;
    });
    out.n_sources = Object.keys(sellers).length;
    if (!offers.length) { out.reason = 'khong_co_gia'; return out; }
    if (!input.trusted && out.n_sources < minSources && !brandSite) { out.reason = 'it_nguon'; return out; }
    var cheapest = function (list) {
      return list.length ? list.reduce(function (a, b) { return Number(b.price) < Number(a.price) ? b : a; }) : null;
    };
    // A brand's cheapest item ("thấp nhất của hãng") can show a price is too low, never too high.
    var exact = cheapest(offers.filter(function (o) { return !o.low_only; }));
    var any = cheapest(offers);
    var set = function (o, verdict) {
      out.offer = o;
      out.ref = Math.round(Number(o.price));
      out.ratio = Math.round((unit / Number(o.price)) * 1000) / 1000;
      out.verdict = verdict;
      return out;
    };
    if (exact && unit / Number(exact.price) > high && (unit - Number(exact.price)) * qty > gap) return set(exact, 'dat');
    if (low > 0 && unit / Number(any.price) < low) return set(any, 're');
    return set(exact || any, 'on');
  }

  /** Price cell: a number, or text like "3.790.000", "3tr79", "1.200 USD". Returns {price, currency}. */
  /** "1.200 USD" and "1,200 USD" are both 1200; "1.200,50" and "1,200.50" are 1200.5; "19.99" is 19.99. */
  function usdNumber(s) {
    var d = String(s).replace(/[^0-9.,]/g, '');
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(d)) return parseFloat(d.replace(/\./g, '').replace(',', '.'));
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(d)) return parseFloat(d.replace(/,/g, ''));
    return parseFloat(d.replace(',', '.'));
  }

  function priceOf(cell) {
    if (typeof cell === 'number') return cell > 0 ? { price: cell, currency: 'VND' } : null;
    var s = String(cell || '').trim();
    if (!s) return null;
    var usd = /usd|\$/i.test(s);
    var num = usd ? usdNumber(s) : Finbot.Parsing.parseAmount(s);
    if (!(num > 0)) return null;
    return { price: num, currency: usd ? 'USD' : 'VND' };
  }

  /** Leniently read the first JSON object in a model reply (it may come inside ```json fences). */
  function firstJson(text) {
    var s = String(text || '');
    var i = s.indexOf('{');
    var j = s.lastIndexOf('}');
    if (i < 0 || j <= i) return null;
    try { return JSON.parse(s.slice(i, j + 1)); } catch (e) { return null; }
  }

  /** Whether the note says a quantity ("3 cái", "8 tuýp"), not just the default 1. */
  function qtyGiven(note) {
    var units = P.UNITS.map(norm).join('|');
    return new RegExp('(?:^|\\s)(\\d{1,3})\\s*(?:' + units + ')(?=\\s|$|[,.;:+])').test(norm(note));
  }

  function words(s) { return norm(s).replace(/[^a-z0-9.]+/g, ' ').replace(/\.(?!\d)/g, ' ').trim().split(' ').filter(Boolean); }

  /** "Oral B Genius 9000; oralb genius 9000" -> [["oral","b","genius","9000"], ["oralb","genius","9000"]]. */
  function keywordSets(kw) {
    return String(kw || '').split(';').map(words).filter(function (ws) { return ws.length && ws.join('').length >= 3; });
  }

  /** Words of the best matching alternative (all its words are whole words of the note), or 0. */
  function matchScore(note, kw) {
    var have = {};
    words(note).forEach(function (w) { have[w] = 1; });
    var best = 0;
    keywordSets(kw).forEach(function (ws) {
      if (ws.every(function (w) { return have[w]; }) && ws.length > best) best = ws.length;
    });
    return best;
  }

  /** The size words of a "Quy cách" cell, glued to their unit: "150 ml" -> ["150ml"], "1,5 lít" -> ["1.5l"]. */
  function sizeWords(s) {
    var t = norm(s).replace(/(\d),(\d)/g, '$1.$2').replace(/\blit\b/g, 'l').replace(/(\d)\s+(ml|l|g|kg|gb|tb|mah|w|inch)\b/g, '$1$2');
    return t.replace(/[^a-z0-9.]+/g, ' ').trim().split(' ').filter(function (w) { return /\d/.test(w) && /[a-z]/.test(w); });
  }

  /** True when every size word of the row ("150ml") is in the note. */
  function sizeInNote(note, size) {
    var need = sizeWords(size);
    if (!need.length) return false;
    var have = {};
    sizeWords(note).forEach(function (w) { have[w] = 1; });
    return need.every(function (w) { return have[w]; });
  }

  return { qtyOf: qtyOf, qtyGiven: qtyGiven, keywordSets: keywordSets, matchScore: matchScore,
           sizeWords: sizeWords, sizeInNote: sizeInNote, domainOf: domainOf, isBrandSite: isBrandSite, officialSeller: officialSeller,
           judge: judge, priceOf: priceOf, firstJson: firstJson, norm: norm };
})();

/* ---------- storage ---------- */

Finbot.Store.prototype._priceChecksSheet_ = function () {
  var name = Finbot.HIDDEN.priceChecks;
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

Finbot.Store.prototype.listPriceChecks = function (filter) {
  if (!this._sheet_(Finbot.HIDDEN.priceChecks)) return [];
  var rows = this._readAll_(Finbot.HIDDEN.priceChecks);
  filter = filter || {};
  return rows.filter(function (r) {
    if (filter.household_id != null && Number(r.household_id) !== Number(filter.household_id)) return false;
    if (filter.user_id != null && Number(r.user_id) !== Number(filter.user_id)) return false;
    if (filter.tx_sheet_id != null && Number(r.tx_sheet_id) !== Number(filter.tx_sheet_id)) return false;
    return true;
  });
};

Finbot.Store.prototype.insertPriceCheck = function (obj) {
  if (!this._sheet_(Finbot.HIDDEN.priceChecks)) this._priceChecksSheet_();
  this._append_(Finbot.HIDDEN.priceChecks, obj);
  return obj;
};

Finbot.Store.prototype.updatePriceCheck = function (row, fields) {
  this._updateRow_(Finbot.HIDDEN.priceChecks, row._row, fields);
};

/**
 * The visible "Bảng giá" tab: [{ keyword, brand, model, size, per, price, currency, low_only, seller, url, updated }].
 * Empty if missing. Columns are found by header name, so a column added or moved by hand does not break it.
 */
Finbot.Store.prototype.priceTable = function () {
  var sh = this.ss.getSheetByName(Finbot.PRICE.TABLE);
  if (!sh) return [];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var width = Finbot.PRICE.TABLE_HEADERS.length + 4;
  var vals = sh.getRange(1, 1, last, width).getValues();
  var head = vals[0].map(function (h) { return Finbot.Parsing.norm(h || ''); });
  var col = function (name) { return head.indexOf(Finbot.Parsing.norm(name)); };
  var c = { kw: col('Từ khóa'), brand: col('Hãng'), model: col('Mẫu'), size: col('Quy cách'), per: col('Số món mỗi giá'),
            price: col('Giá bán thấp nhất'), kind: col('Loại giá'), seller: col('Nơi bán'), updated: col('Ngày cập nhật'),
            url: col('Nguồn') };
  if (c.kw < 0 || c.price < 0) return [];
  var cell = function (r, i) { return i < 0 ? '' : r[i]; };
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    var r = vals[i];
    var kw = String(cell(r, c.kw) || '').trim();
    var p = Finbot.PriceCheck.priceOf(cell(r, c.price));
    if (!kw || !p) continue;
    var per = parseInt(cell(r, c.per), 10);
    out.push({ keyword: kw, brand: String(cell(r, c.brand) || ''), model: String(cell(r, c.model) || ''),
               size: String(cell(r, c.size) || ''), per: per >= 1 ? per : 1, price: p.price, currency: p.currency,
               low_only: Finbot.Parsing.norm(cell(r, c.kind) || '').indexOf('thap nhat') >= 0,
               seller: String(cell(r, c.seller) || '').trim(), url: String(cell(r, c.url) || '').trim(),
               updated: cell(r, c.updated) });
  }
  return out;
};

Finbot.Store.prototype._visibleTab_ = function (name, headers) {
  var sh = this.ss.getSheetByName(name);
  if (sh) return sh;
  sh = this.ss.insertSheet(name);
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  return sh;
};

Finbot.Store.prototype.ensurePriceTable = function () {
  var had = !!this.ss.getSheetByName(Finbot.PRICE.TABLE);
  this._visibleTab_(Finbot.PRICE.TABLE, Finbot.PRICE.TABLE_HEADERS);
  return !had;
};

/** "Cần giá": purchases whose note matched no row. A scheduled job fills the table and sets Trạng thái. */
Finbot.Store.prototype.needPriceIds = function () {
  var sh = this.ss.getSheetByName(Finbot.PRICE.NEED);
  var ids = {};
  if (!sh || sh.getLastRow() < 2) return ids;
  sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r) { if (r[0] !== '' && r[0] !== null) ids[String(r[0])] = 1; });
  return ids;
};

Finbot.Store.prototype.addNeedPrice = function (row) {
  var sh = this._visibleTab_(Finbot.PRICE.NEED, Finbot.PRICE.NEED_HEADERS);
  var at = sh.getLastRow() + 1;
  sh.getRange(at, 1, 1, Finbot.PRICE.NEED_HEADERS.length).setValues([[
    row.sheet_id, row.note, row.amount, row.qty, row.day, row.author, Finbot.PRICE.NEED_WAITING, ''
  ]]);
};

/* ---------- settings ---------- */

Finbot.FinanceApp.prototype.priceSettings = function (hh) {
  var g = function (k, d) { return this.store.getKv(k + ':' + hh, d); }.bind(this);
  var low = g('price_low', '');
  var usd = parseInt(g('price_usd', ''), 10);
  return {
    on: g('price_check', 'bat') !== 'tat',
    source: g('price_source', 'bang') === 'google' ? 'google' : 'bang',
    low: low === 'tat' ? 0 : (low !== '' && Number(low) > 0 && Number(low) < 1 ? Number(low) : Finbot.PRICE.LOW_DEFAULT),
    usd: usd > 1000 ? usd : Finbot.PRICE.USD_VND_DEFAULT
  };
};

/** A personal purchase that may have a listed price. */
Finbot.FinanceApp.prototype.isPriceCandidate = function (r, todayS) {
  if (!r || r.kind !== 'expense') return false;
  if (Number(r.imported || 0) !== 0 || !(Number(r.user_id) > 0)) return false;
  if (r.sheet_id === null || r.sheet_id === undefined || r.sheet_id === '') return false;
  if (Finbot.PRICE.CATS.indexOf(r.category) < 0) return false;
  if (Number(r.amount) < Finbot.PRICE.MIN_AMOUNT) return false;
  var day = String(r.day);
  if (day < Finbot.PRICE.SINCE) return false;
  var from = Finbot.parseIsoDate(todayS).add({ days: -Finbot.PRICE.LOOKBACK_DAYS }).isoDate();
  return day >= from && day <= todayS;
};

/* ---------- price sources ---------- */

/**
 * Ready-made table. Rows whose keywords all appear in the note; the most specific keyword wins.
 * When the product comes in several sizes at clearly different prices and the note names none,
 * the answer is ask: 'quy_cach' with the sizes, so the bot asks the member instead of guessing.
 */
Finbot.FinanceApp.prototype.lookupTable = function (note, settings) {
  var PC = Finbot.PriceCheck;
  if (!this._ptab) this._ptab = this.store.priceTable();
  var top = 0;
  var hits = [];
  this._ptab.forEach(function (row) {
    var s = PC.matchScore(note, row.keyword);
    if (!s) return;
    if (s > top) { top = s; hits = []; }
    if (s === top) hits.push(row);
  });
  var base = { ok: true, trusted: true, qty: PC.qtyOf(note), qty_given: PC.qtyGiven(note), offers: [], product: '' };
  if (!hits.length) return base;
  var sized = hits.filter(function (r) { return PC.sizeInNote(note, r.size); });
  if (sized.length) hits = sized;
  var unitPrice = function (r) { return (r.currency === 'USD' ? r.price * settings.usd : r.price) / r.per; };
  var sizes = {};
  hits.forEach(function (r) {
    var k = PC.sizeWords(r.size).join(' ');
    if (!sized.length && k && !r.low_only) {
      if (!sizes[k] || unitPrice(r) < sizes[k].price) sizes[k] = { size: r.size, price: unitPrice(r) };
    }
  });
  var opts = Object.keys(sizes).map(function (k) { return sizes[k]; });
  if (opts.length > 1) {
    var lo = Math.min.apply(null, opts.map(function (o) { return o.price; }));
    var hi = Math.max.apply(null, opts.map(function (o) { return o.price; }));
    if (hi > lo * 1.2) {
      base.ask = 'quy_cach';
      base.options = opts.sort(function (a, b) { return a.price - b.price; });
      base.product = [hits[0].brand, hits[0].model].filter(Boolean).join(' ') || hits[0].keyword.split(';')[0];
      return base;
    }
  }
  base.product = [hits[0].brand, hits[0].model].filter(Boolean).join(' ') || hits[0].keyword.split(';')[0];
  base.offers = hits.map(function (r) {
    return { price: unitPrice(r), seller: r.seller || 'Bảng giá', url: r.url, brand_site: false, low_only: r.low_only,
             size: r.size };
  });
  return base;
};

Finbot.PRICE_PROMPT = [
  'Bạn tra giá bán lẻ HIỆN TẠI tại Việt Nam của đúng sản phẩm được nêu trong ghi chú chi tiêu của một gia đình.',
  'Dùng Google Search. Chỉ lấy nơi bán chính hãng: CellphoneS, Thế Giới Di Động, Điện Máy Xanh, FPT Shop, Hasaki, ' +
  'Hoàng Hà Mobile, Tiki Trading, Nguyễn Kim, Guardian, gian hàng Shopee Mall hoặc LazMall chính hãng, hoặc trang chính thức của hãng.',
  'Chỉ lấy giá đang bán (giá sau giảm). KHÔNG lấy giá gạch ngang, giá gốc, giá tham khảo, giá hàng cũ, hàng xách tay, hàng trưng bày.',
  'Giá phải là của MỘT món đúng mẫu, đúng phiên bản (combo hay lẻ), đúng dung tích, kích cỡ như ghi chú. ' +
  'Nếu ghi chú không đủ để biết phiên bản hoặc dung tích mà sản phẩm có nhiều loại giá khác nhau thì variant_clear = false.',
  'qty là số món trong khoản chi (ví dụ "3 cái" = 3, "8 tuýp" = 8); không ghi thì 1.',
  'is_product = false nếu ghi chú không nêu một sản phẩm cụ thể có hãng (ví dụ "đi chợ", "shopping", "ăn lẩu").',
  'Không bịa. Không tìm thấy thì offers là mảng rỗng.',
  'Chỉ trả về MỘT đối tượng JSON, không thêm chữ nào khác: {"is_product": bool, "product": string, "brand": string, ' +
  '"qty": số nguyên, "variant_clear": bool, "offers": [{"seller_domain": string, "price": số, "currency": "VND" hoặc "USD", ' +
  '"official": bool, "url": string}]}'
].join('\n');

/**
 * Google lookup through Gemini with the google_search tool. Never throws. An offer counts only when
 * its seller is official AND its domain appears in the grounding sources Google returned, so a
 * seller the model made up is dropped. Results are cached per product for 7 days in kv.
 */
Finbot.FinanceApp.prototype.lookupGoogle = function (note, settings) {
  var PC = Finbot.PriceCheck;
  var props = (typeof PropertiesService !== 'undefined') ? PropertiesService.getScriptProperties() : null;
  var key = props ? String(props.getProperty('PRICE_API_KEY') || '').trim() : '';
  if (!key) return { ok: false, error: 'no_key' };
  if (typeof UrlFetchApp === 'undefined') return { ok: false, error: 'no_fetch' };
  var cacheKey = 'gia:' + PC.norm(note).replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 120);
  var cached = this.store.getKv(cacheKey, '');
  if (cached) {
    try {
      var c = JSON.parse(cached);
      if (c && c.at && Finbot.parseIsoDate(c.at).add({ days: Finbot.PRICE.CACHE_DAYS }).isoDate() > this.clock().isoDate()) {
        c.result.cached = true;
        return c.result;
      }
    } catch (e) {}
  }
  var model = String((props && props.getProperty('PRICE_MODEL')) || 'gemini-3.5-flash-lite').trim();
  var body = {
    systemInstruction: { parts: [{ text: Finbot.PRICE_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: 'Ghi chú: ' + String(note || '').slice(0, 200) }] }],
    tools: [{ google_search: {} }],
    generationConfig: { maxOutputTokens: 1024 }
  };
  var res;
  try {
    res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key },
      payload: JSON.stringify(body), muteHttpExceptions: true
    });
  } catch (e2) { return { ok: false, error: 'fetch' }; }
  var code = res.getResponseCode();
  if (code !== 200) return { ok: false, error: 'http_' + code };
  var parsed;
  try { parsed = JSON.parse(res.getContentText()); } catch (e3) { return { ok: false, error: 'bad_json' }; }
  var cand = parsed && parsed.candidates && parsed.candidates[0];
  if (!cand || !cand.content || !cand.content.parts) return { ok: false, error: 'empty' };
  var text = cand.content.parts.filter(function (p) { return p && !p.thought && typeof p.text === 'string'; })
    .map(function (p) { return p.text; }).join('');
  var data = PC.firstJson(text);
  if (!data) return { ok: false, error: 'bad_json' };
  var grounded = {};
  var chunks = (cand.groundingMetadata && cand.groundingMetadata.groundingChunks) || [];
  chunks.forEach(function (ch) {
    var w = ch && ch.web;
    if (!w) return;
    // The uri is a Google redirect; the title carries the source's domain.
    [w.title, w.domain, w.uri].forEach(function (s) { var d = PC.domainOf(s); if (d && d.indexOf('.') > 0) grounded[d] = 1; });
  });
  var isGrounded = function (d) {
    return Object.keys(grounded).some(function (g) { return g === d || g.slice(-d.length - 1) === '.' + d || d.slice(-g.length - 1) === '.' + g; });
  };
  var brand = String(data.brand || '');
  var offers = [];
  (Array.isArray(data.offers) ? data.offers : []).forEach(function (o) {
    if (!o) return;
    var d = PC.domainOf(o.seller_domain || o.url);
    var price = Number(o.price);
    if (!d || !(price > 0)) return;
    var cur = String(o.currency || 'VND').toUpperCase();
    if (cur !== 'VND' && cur !== 'USD') return;
    if (!PC.officialSeller(d, brand) || !isGrounded(d)) return;
    var market = Finbot.PRICE.MARKETS.some(function (m) { return d === m || d.slice(-m.length - 1) === '.' + m; });
    if (market && o.official !== true) return;
    var url = String(o.url || '');
    offers.push({ price: cur === 'USD' ? price * settings.usd : price, seller: d,
                  url: PC.domainOf(url) === d ? url : '', brand_site: PC.isBrandSite(d, brand) });
  });
  var result = {
    ok: true, product: String(data.product || '').slice(0, 120), trusted: false,
    is_product: data.is_product !== false, variant_clear: data.variant_clear !== false,
    qty: Number(data.qty) >= 1 ? Math.round(Number(data.qty)) : PC.qtyOf(note), offers: offers
  };
  this.store.setKv(cacheKey, JSON.stringify({ at: this.clock().isoDate(), result: result }));
  return result;
};

/* ---------- checking and messages ---------- */

Finbot.FinanceApp.prototype._priceTryKey = function (hh, sid) { return 'price_try:' + hh + ':' + sid; };

/**
 * Compare one entry. answer: what the member typed after /kiemgia <mã khoản> (size, quantity), or ''.
 * Returns { row, j } where row is the _price_checks row to save and j.verdict is
 * 'dat' | 're' | 'on' | 'hoi' (ask the member) | 'khong_ro' | 'loi'. Never throws on a lookup error.
 */
Finbot.FinanceApp.prototype._checkOne = function (t, st, prev, answer) {
  var PC = Finbot.PriceCheck;
  var note = answer ? t.note + ' ' + answer : t.note;
  var found;
  try {
    found = st.source === 'google' ? this.lookupGoogle(note, st) : this.lookupTable(note, st);
  } catch (e) {
    found = { ok: false, error: 'exception' };
  }
  if (answer && PC.qtyGiven(answer)) { found.qty = PC.qtyOf(answer); found.qty_given = true; }
  var row = {
    tx_sheet_id: t.sheet_id, household_id: t.household_id, user_id: t.user_id, note: t.note, amount: Number(t.amount),
    day: t.day, source: st.source, product: found.product || '', qty: found.qty || null, unit_paid: null, ref_price: null,
    ref_seller: '', ref_url: '', n_sources: 0, ratio: null, verdict: 'loi', reason: '', checked_at: this.clock().ts(),
    sent_at: prev ? prev.sent_at : null, tries: (prev ? Number(prev.tries || 0) : 0) + 1,
    answer: answer || (prev ? prev.answer || '' : '')
  };
  var j;
  if (!found.ok) {
    j = { verdict: Number(row.tries) >= Finbot.PRICE.MAX_TRIES ? 'khong_ro' : 'loi', reason: found.error };
  } else if (found.ask) {
    j = { verdict: 'hoi', reason: found.ask, options: found.options };
  } else if (found.is_product === false) {
    j = { verdict: 'khong_ro', reason: 'khong_phai_san_pham' };
  } else if (found.variant_clear === false) {
    j = { verdict: 'hoi', reason: 'quy_cach', options: [] };
  } else if (!found.offers || !found.offers.length) {
    j = { verdict: 'khong_ro', reason: 'chua_co_gia' };
  } else {
    j = PC.judge({ amount: t.amount, qty: found.qty, offers: found.offers, trusted: found.trusted }, { low: st.low });
    // "mua đắt" by about 2, 3, 4... times with no quantity written: more likely several items. Ask.
    if (j.verdict === 'dat' && !found.qty_given) {
      var k = Math.round(j.ratio);
      if (k >= 2 && Math.abs(j.ratio - k) / k <= 0.1) { j.verdict = 'hoi'; j.reason = 'so_luong'; }
    }
  }
  row.verdict = j.verdict;
  row.reason = j.reason || '';
  if (j.unit_paid !== undefined) row.unit_paid = j.unit_paid;
  if (j.ref !== undefined) row.ref_price = j.ref;
  if (j.offer) { row.ref_seller = j.offer.seller || ''; row.ref_url = j.offer.url || ''; }
  row.n_sources = j.n_sources || 0;
  if (j.ratio !== undefined) row.ratio = j.ratio;
  return { row: row, j: j };
};

/**
 * Compare the due entries and return the messages to send: [{ chat_id, user_id, household_id, text, row }].
 * Each checked entry gets one row in _price_checks. An entry not in the table goes to "Cần giá" and is
 * compared again on later ticks (within 7 days) once a row is added; a lookup error is retried 3 times.
 */
Finbot.FinanceApp.prototype.duePriceChecks = function () {
  var now = this.clock();
  if (now.hour < Finbot.REMINDER_HOUR || now.hour >= Finbot.PRICE.LAST_HOUR) return [];
  var todayS = now.isoDate();
  var self = this;
  var done = {};
  this._ptab = null;
  this.store.listPriceChecks({}).forEach(function (r) { done[r.household_id + ':' + r.tx_sheet_id] = r; });
  var need = null;
  var settings = {};
  var members = {};
  var lookups = 0;
  var out = [];
  this.store.listTx({ kind: 'expense', imported: 0 }).forEach(function (t) {
    var hh = t.household_id;
    if (!settings[hh]) {
      settings[hh] = self.priceSettings(hh);
      self.store.listMembers(hh).forEach(function (x) { members[hh + ':' + x.user_id] = x; });
    }
    var st = settings[hh];
    if (!st.on || !self.isPriceCandidate(t, todayS)) return;
    var prev = done[hh + ':' + t.sheet_id];
    var waitingPrice = prev && prev.verdict === 'khong_ro' && prev.reason === 'chua_co_gia' && st.source === 'bang';
    if (prev && prev.verdict !== 'loi' && !waitingPrice) return;
    if (prev && prev.verdict === 'loi' && Number(prev.tries || 0) >= Finbot.PRICE.MAX_TRIES) return;
    var mem = members[hh + ':' + t.user_id];
    if (!mem || mem.chat_id === null || mem.chat_id === '' || mem.chat_id === undefined) return;
    if (Finbot.cacheGet(self._priceTryKey(hh, t.sheet_id))) return;
    if (st.source === 'google') {
      if (lookups >= Finbot.PRICE.MAX_LOOKUPS_PER_TICK) return;
      lookups++;
    }
    var res = self._checkOne(t, st, prev, '');
    var row = res.row, j = res.j;
    if (waitingPrice && j.verdict === 'khong_ro' && j.reason === 'chua_co_gia') return; // nothing new, no write
    if (j.verdict === 'loi') Finbot.cachePut(self._priceTryKey(hh, t.sheet_id), '1', Finbot.PRICE.RETRY_SECONDS);
    if (j.verdict === 'khong_ro' && j.reason === 'chua_co_gia' && st.source === 'bang') {
      if (!need) need = self.store.needPriceIds();
      if (!need[String(t.sheet_id)]) {
        self.store.addNeedPrice({ sheet_id: t.sheet_id, note: t.note, amount: Number(t.amount), qty: row.qty || 1,
                                  day: t.day, author: t.author_label || '' });
        need[String(t.sheet_id)] = 1;
      }
    }
    self._savePriceCheck(prev, row);
    var text = self.priceMessage(t, row, j);
    if (text) {
      out.push({ chat_id: Number(mem.chat_id), user_id: Number(t.user_id), household_id: hh, row: row,
                 text: Finbot.personalize(text, t.user_id) });
    }
  });
  return out;
};

Finbot.FinanceApp.prototype._savePriceCheck = function (prev, row) {
  if (prev) this.store.updatePriceCheck(prev, row);
  else this.store.insertPriceCheck(row);
};

Finbot.FinanceApp.prototype._pct = function (ratio) {
  return String(Math.round(ratio * 100)) + '%';
};

/** The message for a verdict, or '' when there is nothing to tell (price fine, no price yet). */
Finbot.FinanceApp.prototype.priceMessage = function (t, row, j) {
  var e = this.e.bind(this), V = this.V.bind(this);
  var what = '<b>' + e(t.note) + '</b> (' + Finbot.fmtDM(Finbot.parseIsoDate(t.day)) + ', ' + V(t.amount) + ')';
  var each = row.qty > 1 ? ' mỗi món' : '';
  var where = e(row.ref_seller || 'nơi bán chính hãng');
  var src = row.ref_url ? '\n🔗 ' + e(row.ref_url) : '';
  var since = row.source === 'bang' ? 'theo Bảng giá' : 'tra ngày ' + Finbot.fmtDM(this.clock());
  var sid = '<code>/kiemgia ' + t.sheet_id + ' ';
  var only = '\n🔒 Chỉ {{u}} nhận được tin này.';
  if (j.verdict === 'dat') {
    var over = (row.unit_paid - row.ref_price) * (row.qty || 1);
    return '💸 <b>Có thể {{u}} đã mua đắt</b>\n' +
      'Khoản ' + what + ': ' + V(row.unit_paid) + each + ', cao hơn ' + this._pct(j.ratio - 1) +
      ' so với giá đang bán thấp nhất ' + V(row.ref_price) + ' ở ' + where + ' (' + since + '), tức trả thêm khoảng ' + V(over) + '.\n' +
      '• Nếu mua trên sàn và hàng còn nguyên, {{u}} xem còn trả hàng được không (Shopee: 15 ngày từ khi nhận hàng).\n' +
      '• Lần sau {{u}} xem giá ở ' + where + ' trước.' +
      '\nGhi sai số lượng hoặc quy cách thì gõ ' + sid + '3 cái</code> để {{e}} so lại.' + src + only;
  }
  if (j.verdict === 're') {
    return '⚠️ <b>Giá thấp bất thường</b>\n' +
      'Khoản ' + what + ': ' + V(row.unit_paid) + each + ', chỉ bằng ' + this._pct(j.ratio) +
      ' giá đang bán chính hãng thấp nhất ' + V(row.ref_price) + ' ở ' + where + ' (' + since + '). Hàng có thể không chính hãng.\n' +
      '• {{U}} kiểm tra số seri hoặc tem chống giả trên trang của hãng.\n' +
      '• Nếu nghi hàng giả và mua trên Shopee, {{u}} có 15 ngày từ khi nhận hàng để yêu cầu trả hàng với lý do "Hàng giả, hàng nhái".' +
      src + only;
  }
  if (j.verdict === 'hoi' && j.reason === 'so_luong') {
    return '🏷️ <b>{{U}} mua mấy món?</b>\n' +
      'Khoản ' + what + ': nếu là 1 món thì cao hơn nhiều so với giá đang bán thấp nhất ' + V(row.ref_price) + ' ở ' + where + '.\n' +
      'Gõ ' + sid + '3 cái</code> (đúng số món) để {{e}} so lại. Đúng là 1 món thì gõ ' + sid + '1 cái</code>.' + only;
  }
  if (j.verdict === 'hoi') {
    var list = (j.options || []).map(function (o) { return '• ' + e(o.size) + ': ' + V(Math.round(o.price)); }).join('\n');
    var ex = (j.options && j.options.length) ? e(j.options[0].size) : '150ml';
    return '🏷️ <b>Cho {{e}} hỏi quy cách</b>\n' +
      'Khoản ' + what + ' có nhiều loại giá khác nhau' + (list ? ':\n' + list : '.') + '\n' +
      'Gõ ' + sid + ex + '</code> (mua nhiều thì thêm số lượng, vd ' + sid + '2 chai ' + ex + '</code>) để {{e}} so giá. ' +
      'Không cần thì {{u}} bỏ qua tin này.' + only;
  }
  return '';
};

Finbot.FinanceApp.prototype.markPriceSent = function (item) {
  var rows = this.store.listPriceChecks({ household_id: item.household_id, tx_sheet_id: item.row.tx_sheet_id });
  if (rows.length) this.store.updatePriceCheck(rows[0], { sent_at: this.clock().ts() });
};

/** /kiemgia <mã khoản> <quy cách, số lượng>: the member's answer to a question about their own entry. */
Finbot.FinanceApp.prototype.priceAnswer = function (m, sid, answer) {
  var hh = m.household_id;
  var t = this._findExpense ? this._findExpense(hh, sid) : null;
  if (!t) return '🤷 Không thấy khoản chi mã ' + sid + ' trong sổ.';
  if (Number(t.user_id) !== Number(m.user_id)) return '🔒 Khoản này do người khác ghi, chỉ người ghi mới so giá được.';
  if (!answer) return '✍️ Gõ thêm quy cách hoặc số lượng, vd <code>/kiemgia ' + sid + ' 2 chai 150ml</code>';
  var st = this.priceSettings(hh);
  this._ptab = null;
  var prevRows = this.store.listPriceChecks({ household_id: hh, tx_sheet_id: sid });
  var prev = prevRows.length ? prevRows[0] : null;
  var res = this._checkOne(t, st, prev, String(answer).slice(0, 80));
  res.row.tries = prev ? Number(prev.tries || 0) : 1;
  res.row.sent_at = this.clock().ts();
  this._savePriceCheck(prev, res.row);
  var text = this.priceMessage(t, res.row, res.j);
  if (text) return text;
  var r = res.row;
  if (res.j.verdict === 'on') {
    return '👌 Khoản <b>' + this.e(t.note) + '</b>: ' + this.V(r.unit_paid) + (r.qty > 1 ? ' mỗi món' : '') + ', bằng ' +
      this._pct(r.ratio) + ' giá đang bán thấp nhất ' + this.V(r.ref_price) + ' ở ' + this.e(r.ref_seller) + '. Giá ổn.';
  }
  if (res.j.reason === 'chua_co_gia') {
    var need = this.store.needPriceIds();
    if (!need[String(t.sheet_id)]) {
      this.store.addNeedPrice({ sheet_id: t.sheet_id, note: t.note + ' (' + answer + ')', amount: Number(t.amount),
                                qty: r.qty || 1, day: t.day, author: t.author_label || '' });
    }
    return '📝 Món này chưa có trong Bảng giá. {{E}} đã ghi vào tab Cần giá, có giá rồi {{e}} sẽ so lại.';
  }
  return '🤔 {{E}} chưa so được khoản này lúc này.';
};

/* ---------- /kiemgia ---------- */

Finbot.PRICE_VERDICT_TEXT = { dat: 'mua đắt', re: 'rẻ bất thường', on: 'giá ổn', khong_ro: 'chưa so được', loi: 'đang thử lại', hoi: 'chờ {{u}} trả lời' };

Finbot.FinanceApp.prototype.cmd_kiemgia = function (m, args) {
  var hh = m.household_id;
  var words = String(args || '').trim().split(/\s+/).filter(Boolean);
  var w0 = words.length ? Finbot.Parsing.norm(words[0]) : '';
  var w1 = words.length > 1 ? Finbot.Parsing.norm(words[1]) : '';
  var st = this.priceSettings(hh);
  var self = this;
  if (/^\d{1,12}$/.test(w0)) return [this.priceAnswer(m, Number(w0), words.slice(1).join(' '))];
  if (w0 === 'tat' || w0 === 'bat') {
    this.store.setKv('price_check:' + hh, w0);
    return [w0 === 'tat' ? '🔕 Đã tắt kiểm tra giá. Bật lại: <code>/kiemgia bat</code>'
                         : '🔔 Đã bật kiểm tra giá cho món từ ' + this.V(Finbot.PRICE.MIN_AMOUNT) + ' có hãng và mẫu.'];
  }
  if (w0 === 'nguon') {
    if (w1 === 'google') {
      this.store.setKv('price_source:' + hh, 'google');
      return ['🔎 Nguồn giá: <b>tra Google</b>. Cần khóa riêng PRICE_API_KEY ở dự án Gemini đã bật thanh toán; ' +
              'khi khóa lỗi hay hết tiền, {{e}} vẫn ghi sổ bình thường, chỉ không cảnh báo.'];
    }
    if (w1 === 'bang') {
      this.store.setKv('price_source:' + hh, 'bang');
      var made = this.store.ensurePriceTable();
      return ['📋 Nguồn giá: <b>Bảng giá</b> trong file sổ' + (made ? ' ({{e}} vừa tạo tab này)' : '') + '. ' +
              'Mỗi dòng một món và một quy cách: Từ khóa (vd: oral b genius 9000), Hãng, Mẫu, Quy cách, Số món mỗi giá, ' +
              'Giá bán thấp nhất, Loại giá, Nơi bán, Ngày cập nhật, Nguồn. Món chưa có giá {{e}} ghi vào tab Cần giá.'];
    }
    return ['✍️ Cú pháp: <code>/kiemgia nguon bang</code> hoặc <code>/kiemgia nguon google</code>'];
  }
  if (w0 === 're') {
    if (w1 === 'tat') {
      this.store.setKv('price_low:' + hh, 'tat');
      return ['👌 Không báo khi mua rẻ nữa, chỉ báo khi mua đắt.'];
    }
    var pct = parseInt(w1, 10);
    if (!(pct >= 1 && pct <= 90)) return ['✍️ Cú pháp: <code>/kiemgia re 20</code> (báo khi giá dưới 20% giá bán) hoặc <code>/kiemgia re tat</code>'];
    this.store.setKv('price_low:' + hh, String(pct / 100));
    return ['✅ Báo rẻ bất thường khi giá trả dưới <b>' + pct + '%</b> giá đang bán chính hãng.'];
  }
  if (w0 === 'usd') {
    var rate = parseInt(String(words[1] || '').replace(/[^0-9]/g, ''), 10);
    if (!(rate > 1000)) return ['✍️ Cú pháp: <code>/kiemgia usd 26000</code>'];
    this.store.setKv('price_usd:' + hh, String(rate));
    return ['✅ Tỷ giá quy đổi giá USD: ' + this.V(rate) + '/USD.'];
  }
  if (w0) {
    return ['✍️ Cú pháp: <code>/kiemgia</code>, <code>/kiemgia nguon bang|google</code>, <code>/kiemgia re 20|tat</code>, ' +
            '<code>/kiemgia usd 26000</code>, <code>/kiemgia tat|bat</code>, hoặc trả lời câu hỏi: <code>/kiemgia 1068 150ml</code>'];
  }
  var lines = ['🏷️ <b>Kiểm tra giá so với giá niêm yết</b>',
    'Trạng thái: ' + (st.on ? 'đang bật' : 'đang tắt') + ' • nguồn: ' + (st.source === 'google' ? 'tra Google' : 'Bảng giá'),
    'Báo mua đắt: trên ' + Math.round(Finbot.PRICE.HIGH_RATIO * 100) + '% giá đang bán thấp nhất và chênh trên ' + this.V(Finbot.PRICE.HIGH_GAP),
    'Báo rẻ bất thường: ' + (st.low > 0 ? 'dưới ' + Math.round(st.low * 100) + '% giá đang bán' : 'tắt'),
    'Chỉ món từ ' + this.V(Finbot.PRICE.MIN_AMOUNT) + ', không tính ăn uống, đi lại, hóa đơn, trả nợ, tiết kiệm. Tin báo chỉ gửi riêng người ghi.'];
  var mine = this.store.listPriceChecks({ household_id: hh, user_id: m.user_id })
    .filter(function (r) { return r.verdict && r.verdict !== 'loi'; })
    .sort(function (a, b) { return String(b.day).localeCompare(String(a.day)); }).slice(0, 5);
  if (mine.length) {
    lines.push('', '<b>Lần kiểm tra gần đây của {{u}}</b>');
    mine.forEach(function (r) {
      lines.push('• ' + self.e(r.note) + ': ' + Finbot.PRICE_VERDICT_TEXT[r.verdict] +
                 (r.ratio ? ' (' + self._pct(Number(r.ratio)) + ' giá bán)' : ''));
    });
  }
  return [lines.join('\n')];
};

Finbot.COMMANDS.push(['kiemgia', 'Cảnh báo giá so với giá niêm yết']);
Finbot.HELP_TEXT = Finbot.HELP_TEXT.replace('\n\n<b>5. Nhắc hẹn đóng tiền</b>',
  '\n/kiemgia — món có hãng và mẫu từ 300k: {{e}} so với giá đang bán chính hãng, báo riêng người ghi khi mua đắt ' +
  '(trên 120%) hoặc rẻ bất thường (dưới 20%) • <code>/kiemgia re tat</code> tắt báo rẻ' +
  '\n\n<b>5. Nhắc hẹn đóng tiền</b>');

/* ---------- wiring into the 10-minute trigger ---------- */

Finbot.Webhook.tickPriceChecks = function () {
  var now = Finbot.nowLocal();
  if (now.hour < Finbot.REMINDER_HOUR || now.hour >= Finbot.PRICE.LAST_HOUR) return 0;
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
    var warns = app.duePriceChecks();
    for (var i = 0; i < warns.length; i++) {
      if (Finbot.Webhook.send(token, warns[i].chat_id, warns[i].text)) { app.markPriceSent(warns[i]); n++; }
    }
  } catch (err) {
    if (typeof Logger !== 'undefined') Logger.log('tickPriceChecks error: ' + String(err).slice(0, 200));
  } finally {
    try { if (lock) lock.releaseLock(); } catch (x) {}
  }
  return n;
};

(function () {
  var tickBeforePrice = Finbot.Webhook.tickReminders;
  Finbot.Webhook.tickReminders = function () {
    var r = tickBeforePrice.apply(this, arguments);
    try { Finbot.Webhook.tickPriceChecks(); } catch (e) {
      if (typeof Logger !== 'undefined') Logger.log('tickPriceChecks error: ' + String(e).slice(0, 200));
    }
    return r;
  };
})();
