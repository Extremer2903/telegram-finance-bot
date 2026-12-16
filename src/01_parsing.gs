/**
 * Vietnamese free-text money parser — port of finbot/parsing.py.
 * Word boundaries are Unicode-aware so "thuê"/"thú" are not treated as income "thu".
 */
var Finbot = Finbot || {};

Finbot.Parsing = (function () {
  var MAX_AMOUNT = Finbot.MAX_AMOUNT;
  var UNIT_MULT = {
  "k": 1000,
  "nghìn": 1000,
  "nghin": 1000,
  "ngàn": 1000,
  "ngan": 1000,
  "ng": 1000,
  "tr": 1000000,
  "triệu": 1000000,
  "trieu": 1000000,
  "củ": 1000000,
  "cu": 1000000,
  "m": 1000000,
  "tỷ": 1000000000,
  "tỉ": 1000000000,
  "ty": 1000000000,
  "ti": 1000000000,
  "đ": 1,
  "d": 1,
  "vnd": 1,
  "vnđ": 1,
  "đồng": 1,
  "dong": 1
};
  var CATEGORIES = {
  "an_uong": [
    "Ăn uống",
    "🍜",
    false
  ],
  "do_uong": [
    "Cà phê & đồ uống",
    "☕",
    false
  ],
  "di_chuyen": [
    "Di chuyển",
    "🛵",
    false
  ],
  "hoa_don": [
    "Hóa đơn & nhà ở",
    "🧾",
    false
  ],
  "suc_khoe": [
    "Sức khỏe",
    "💊",
    false
  ],
  "giao_duc": [
    "Giáo dục",
    "📚",
    false
  ],
  "gia_dinh": [
    "Gia đình & con cái",
    "👨‍👩‍👧",
    false
  ],
  "mua_sam": [
    "Mua sắm",
    "🛍️",
    false
  ],
  "giai_tri": [
    "Giải trí & du lịch",
    "🎮",
    true
  ],
  "lam_dep": [
    "Làm đẹp",
    "💅",
    true
  ],
  "qua_tang": [
    "Quà tặng & hiếu hỉ",
    "🎁",
    false
  ],
  "tiet_kiem": [
    "Tiết kiệm & đầu tư",
    "🏦",
    false
  ],
  "tra_no": [
    "Trả nợ",
    "💳",
    false
  ],
  "khac": [
    "Khác",
    "📦",
    false
  ],
  "luong": [
    "Lương",
    "💼",
    false
  ],
  "thuong": [
    "Thưởng",
    "🎉",
    false
  ],
  "thu_khac": [
    "Thu nhập khác",
    "💰",
    false
  ]
};
  var KEYWORDS = {
  "an_uong": [
    "an sang",
    "an trua",
    "an toi",
    "an vat",
    "banh mi",
    "do an",
    "di cho",
    "sieu thi",
    "pizza",
    "kfc",
    "lotteria",
    "mcdonald",
    "hu tieu",
    "trai cay",
    "hoa qua",
    "an uong",
    "nha hang",
    "grabfood",
    "shopeefood",
    "baemin",
    "com trua",
    "bun cha",
    "nuoc mam",
    "mi tom",
    "sup cua",
    "banh cuon",
    "banh xeo",
    "banh canh",
    "banh bao",
    "banh flan",
    "banh ngot",
    "banh kem",
    "banh trang",
    "banh keo",
    "bo kho",
    "bit tet",
    "beefsteak",
    "com tam",
    "com ga",
    "goi cuon",
    "nem ran",
    "nem nuong",
    "nem chua",
    "cha gio",
    "cha ca",
    "hai san",
    "ga ran",
    "ga nuong",
    "vit quay",
    "heo quay",
    "thit quay",
    "hot vit lon",
    "mi quang",
    "mi xao",
    "bun rieu",
    "bun dau",
    "dimsum",
    "sushi",
    "ramen",
    "tokbokki",
    "kimbap",
    "buffet",
    "an khuya",
    "an oc",
    "an kem",
    "an che",
    "yaourt",
    "snack",
    "tau hu",
    "tao pho"
  ],
  "do_uong": [
    "cafe",
    "ca phe",
    "cf",
    "coffee",
    "tra sua",
    "highlands",
    "starbucks",
    "phuc long",
    "tra chanh",
    "sinh to",
    "nuoc ep",
    "nuoc ngot",
    "tra da",
    "nuoc mia",
    "do uong",
    "katinat",
    "the coffee house",
    "tra dao",
    "tra tac",
    "tra xanh",
    "ly tra",
    "nuoc suoi",
    "nuoc dua",
    "nuoc cam",
    "nuoc loc",
    "nuoc tang luc",
    "sting",
    "redbull",
    "pepsi",
    "coca",
    "bac xiu",
    "matcha",
    "ca cao",
    "soda"
  ],
  "di_chuyen": [
    "do xang",
    "grab",
    "grabbike",
    "grabcar",
    "bebike",
    "becar",
    "gojek",
    "xanh sm",
    "taxi",
    "xe om",
    "xe buyt",
    "xe bus",
    "bus",
    "gui xe",
    "ve xe",
    "sua xe",
    "rua xe",
    "thay nhot",
    "phi duong",
    "cau duong",
    "vetc",
    "metro",
    "di chuyen",
    "dau xe",
    "san bay",
    "tu san bay",
    "ra san bay",
    "ve san bay",
    "den san bay",
    "ve khach san",
    "den khach san",
    "xe khach",
    "xe ve que",
    "xe lien tinh",
    "limousine",
    "gui o to",
    "gui oto",
    "do xe",
    "cao toc",
    "phi cao toc",
    "do dau",
    "xe dien",
    "sac xe",
    "va xe",
    "thay lop",
    "lop xe",
    "dat xe",
    "dua don",
    "xe dua don",
    "ve pha",
    "vo xe",
    "banh xe"
  ],
  "hoa_don": [
    "tien dien",
    "hoa don dien",
    "dien nuoc",
    "evn",
    "tien nuoc",
    "hoa don",
    "internet",
    "wifi",
    "tien mang",
    "goi mang",
    "cuoc mang",
    "cuoc dien thoai",
    "nap the",
    "nap dt",
    "tien nha",
    "thue nha",
    "tien phong",
    "tien gas",
    "doi gas",
    "binh gas",
    "tien rac",
    "phi chung cu",
    "phi quan ly",
    "truyen hinh"
  ],
  "suc_khoe": [
    "benh vien",
    "bac si",
    "nha khoa",
    "vitamin",
    "bao hiem",
    "xet nghiem",
    "phong kham",
    "gym",
    "yoga",
    "the hinh",
    "suc khoe",
    "vien phi"
  ],
  "giao_duc": [
    "hoc phi",
    "khoa hoc",
    "tieng anh",
    "giao trinh",
    "van phong pham",
    "hoc them",
    "udemy",
    "coursera",
    "giao duc"
  ],
  "gia_dinh": [
    "sua bot",
    "do choi",
    "bo me",
    "ba me",
    "gui ve nha",
    "cho me",
    "cho bo",
    "gia dinh",
    "dong hoc cho con",
    "nha tre",
    "mam non"
  ],
  "mua_sam": [
    "quan ao",
    "shopee",
    "lazada",
    "tiki",
    "tiktok shop",
    "my pham",
    "nuoc hoa",
    "dien thoai",
    "laptop",
    "tai nghe",
    "dong ho",
    "trang suc",
    "mua sam",
    "do gia dung",
    "ban chai",
    "noi com",
    "noi chien",
    "do dien",
    "dien may",
    "noi that",
    "phu kien",
    "xe dap",
    "xe dap dien",
    "ban phim"
  ],
  "giai_tri": [
    "cgv",
    "lotte cinema",
    "karaoke",
    "game",
    "netflix",
    "spotify",
    "youtube premium",
    "bar",
    "pub",
    "club",
    "du lich",
    "khach san",
    "homestay",
    "ve may bay",
    "concert",
    "giai tri",
    "steam",
    "xem bong",
    "bida",
    "cho thu cung",
    "cocktail",
    "ca canh"
  ],
  "lam_dep": [
    "spa",
    "cat toc",
    "lam toc",
    "goi dau",
    "nail",
    "lam mong",
    "massage",
    "tham my",
    "lam dep",
    "wax"
  ],
  "qua_tang": [
    "sinh nhat",
    "dam cuoi",
    "dam gio",
    "dam ma",
    "mung cuoi",
    "phong bi",
    "tu thien",
    "ung ho",
    "hieu hi",
    "li xi cho",
    "dam tang"
  ],
  "tra_no": [
    "tra no",
    "tra gop",
    "tra gop no",
    "tien no",
    "no thang",
    "lai vay",
    "tra lai vay",
    "tra the tin dung",
    "tra no the",
    "thanh toan no",
    "tra no ngan hang",
    "tra tien vay",
    "tra vay",
    "thanh toan the",
    "thanh toan the tin dung",
    "dong the",
    "tra the"
  ],
  "tiet_kiem": [
    "tiet kiem",
    "gui tiet kiem",
    "dau tu",
    "chung khoan",
    "co phieu",
    "mua vang",
    "crypto",
    "coin"
  ]
};
  var INCOME_KEYWORDS = {
  "luong": [
    "luong",
    "tien luong",
    "nhan luong"
  ],
  "thuong": [
    "thuong",
    "bonus",
    "thuong tet"
  ],
  "thu_khac": [
    "thu nhap",
    "thu",
    "nhan",
    "duoc cho",
    "li xi",
    "hoan tien",
    "cashback",
    "lai tiet kiem",
    "co tuc",
    "tien lai",
    "ban do",
    "freelance",
    "hoa hong",
    "duoc tra",
    "tra lai"
  ]
};

  var _UNITS_SORTED = Object.keys(UNIT_MULT).sort(function (a, b) { return b.length - a.length; });
  var _UNIT_RE = _UNITS_SORTED.map(Finbot.escapeRe).join('|');
  var WORD = 'A-Za-z0-9_\\p{L}\\p{N}';
  var AMOUNT_RE = new RegExp(
    '(?<![' + WORD + '.,])(?<sign>[+\\-])?\\s?(?<num>\\d+(?:[.,]\\d+)*)\\s?(?<unit>' + _UNIT_RE + ')?(?<tail>\\d{1,3})?(?![' + WORD + '])',
    'giu'
  );


  function stripAccents(s) {
    s = String(s).replace(/đ/g, 'd').replace(/Đ/g, 'D');
    return s.normalize('NFD').replace(/\p{M}/gu, '');
  }

  function norm(s) {
    return stripAccents(String(s).normalize('NFC')).toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function numValue(num) {
    var parts = String(num).split(/[.,]/);
    if (parts.length === 1) return parseFloat(parts[0]);
    var seps = String(num).match(/[.,]/g) || [];
    var i;
    var all3 = true;
    for (i = 1; i < parts.length; i++) if (parts[i].length !== 3) all3 = false;
    var uniq = {};
    for (i = 0; i < seps.length; i++) uniq[seps[i]] = true;
    if (all3 && Object.keys(uniq).length === 1) return parseFloat(parts.join(''));
    if (parts.length === 2) return parseFloat(parts[0] + '.' + parts[1]);
    var sepsHead = seps.slice(0, -1);
    var uniqHead = {};
    for (i = 0; i < sepsHead.length; i++) uniqHead[sepsHead[i]] = true;
    var mid3 = true;
    for (i = 1; i < parts.length - 1; i++) if (parts[i].length !== 3) mid3 = false;
    if (Object.keys(uniq).length === 2 && seps[seps.length - 1] !== seps[0] &&
        Object.keys(uniqHead).length === 1 && mid3) {
      return parseFloat(parts.slice(0, -1).join('') + '.' + parts[parts.length - 1]);
    }
    return null;
  }

  function Amount(value, sign, start, end, explicit, qty) {
    this.value = value;
    this.sign = sign;
    this.start = start;
    this.end = end;
    this.explicit = explicit;
    this.qty = !!qty;
  }

  // A bare number straight before an item name is a QUANTITY, not money ("mua 2 thảm", "3 cái áo").
  // A following function word (với, ở, hôm…) means the number is still a price ("cafe 30 với bạn").
  var QTY_NEXT_RE = /^\s+([\p{L}]+)/u;
  var QTY_STOP = {
    'với': 1, 'ở': 1, 'cho': 1, 'tại': 1, 'và': 1, 'nhé': 1, 'nha': 1, 'nhỉ': 1, 'ạ': 1, 'rồi': 1, 'nữa': 1,
    'thôi': 1, 'hôm': 1, 'nay': 1, 'qua': 1, 'mai': 1, 'sáng': 1, 'trưa': 1, 'chiều': 1, 'tối': 1
  };
  function isQtyNumber(text, unit, sign, val, explicit, end) {
    if (unit || sign || explicit || val >= 1000) return false;
    var m = QTY_NEXT_RE.exec(String(text).slice(end));
    return !!m && !QTY_STOP[m[1].toLowerCase()];
  }

  function findAmounts(text) {
    var out = [];
    var re = new RegExp(AMOUNT_RE.source, 'giu');
    var m;
    while ((m = re.exec(String(text))) !== null) {
      var num = m.groups ? m.groups.num : m[2];
      var unit = m.groups ? m.groups.unit : m[3];
      var tail = m.groups ? m.groups.tail : m[4];
      var sign = m.groups ? m.groups.sign : m[1];
      var unitL = unit ? unit.toLowerCase() : null;
      var val = numValue(num);
      if (val === null) continue;
      var mult = unitL ? (UNIT_MULT.hasOwnProperty(unitL) ? UNIT_MULT[unitL] : 1) : 1;
      if (tail) {
        if (!unitL || mult < 1000) continue;
        val = val + parseFloat('0.' + tail);
      }
      var explicit = Boolean(unitL) || /[.,]\d{3}\b/.test(num) || val >= 1000;
      var valVnd;
      if (!unitL && val < 1000) valVnd = val * 1000;
      else valVnd = val * mult;
      var qty = isQtyNumber(text, unitL, sign, val, explicit, m.index + m[0].length);
      out.push(new Amount(Math.round(valVnd), sign || null, m.index, m.index + m[0].length, explicit, qty));
    }
    return out;
  }

  var FX_NUM = '(?<![\\d.,])\\d+(?:[.,]\\d+)*';
  var FOREIGN_RE = new RegExp(
    '(?:[$€£¥]\\s?' + FX_NUM + '|(?<![' + WORD + '])(?:usd|eur|aud)\\s?' + FX_NUM + '|' + FX_NUM + '\\s?(?:k\\s?)?' +
    '(?:[$€£¥]|(?:usd|eur|euro|aud|đô|yên|yen)(?![' + WORD + '])))',
    'giu'
  );
  var SELL_WORD_RE = new RegExp('(?<![' + WORD + '])(?:bán|ban)(?![' + WORD + '])', 'iu');
  var FX_SELL_RE = new RegExp(
    '(?<![' + WORD + '])(?:bán|ban)(?![' + WORD + ']).*?(?:[$€£¥]|(?<![' + WORD + '])(?:usd|eur|euro|aud|đô|ngoại\\s*tệ|ngoai\\s*te)(?![' + WORD + ']))',
    'iu'
  );

  /** Spans of foreign-currency amounts ("100$", "$5", "250 đô", "20 usd"). */
  function foreignSpans(text) {
    var out = [];
    var re = new RegExp(FOREIGN_RE.source, 'giu');
    var m;
    while ((m = re.exec(String(text))) !== null) out.push({ start: m.index, end: m.index + m[0].length, raw: m[0].trim() });
    return out;
  }

  /** findAmounts minus any number that belongs to a foreign-currency amount. */
  function vndAmounts(text) {
    var fx = foreignSpans(text);
    return findAmounts(text).filter(function (a) {
      return !fx.some(function (f) { return a.start < f.end && f.start < a.end; });
    });
  }

  var PRICE_WORD_RE = /(?:^|\s)(?:với\s+)?giá(?:\s+là)?[\s:]*$/iu;

  /** Amounts right after "giá" / "với giá" / "giá là" ("Genius 9000 giá 3tr9" -> 3tr9). */
  function pricedAmounts(text, amts) {
    return amts.filter(function (a) { return PRICE_WORD_RE.test(String(text).slice(0, a.start)); });
  }

  function pickAmount(text) {
    var amts = vndAmounts(text);
    if (!amts.length) return null;
    var priced = pricedAmounts(text, amts);
    if (priced.length === 1) return priced[0];
    var explicit = amts.filter(function (a) { return a.explicit; });
    var moneyLike = amts.filter(function (a) { return !a.qty; });
    var src = explicit.length ? explicit : (moneyLike.length ? moneyLike : amts);
    return src[src.length - 1];
  }


  // ---- Amounts written in words ("phở năm mươi nghìn", "hai trăm rưỡi", "1 triệu 2", "ba chục") ----
  // Rewritten to digits before the regex parser runs. Accented or unaccented input. A phrase with no
  // thousand-scale word ("ba chục", "hai trăm rưỡi") means thousands, like a bare "30"; it is only taken
  // when it ends the item or sits before a money unit, so "mười hai cái bánh" or "tháng mười hai" stay text.
  var NW_DIGIT = {
    mot: 1, 'một': 1, 'mốt': 1, hai: 2, ba: 3, 'bốn': 4, bon: 4, 'tư': 4, 'năm': 5, nam: 5, 'lăm': 5, lam: 5,
    'sáu': 6, sau: 6, 'bảy': 7, bay: 7, 'tám': 8, tam: 8, 'chín': 9, chin: 9
  };
  // Words that only mean a digit after "mươi"/"mười"/another digit, never at the start of a number.
  var NW_TAIL_ONLY = { 'mốt': true, 'lăm': true, lam: true, 'tư': true };
  var NW_SCALE = { 'nghìn': 1e3, nghin: 1e3, 'ngàn': 1e3, ngan: 1e3, 'triệu': 1e6, trieu: 1e6, 'củ': 1e6, cu: 1e6, 'tỷ': 1e9, 'tỉ': 1e9, ty: 1e9 };
  var NW_BLOCK_PREV = {
    'tháng': 1, thang: 1, 'ngày': 1, ngay: 1, 'lớp': 1, lop: 1, 'số': 1, so: 1, 'lần': 1, lan: 1, 'tầng': 1, tang: 1,
    'phòng': 1, phong: 1, 'quận': 1, quan: 1, 'thứ': 1, thu: 1, 'năm': 1, 'tuổi': 1
  };
  var NW_TOKEN_RE = /\d+|\p{L}+/gu;

  function nwKind(w) {
    var a = w.toLowerCase();
    var b = norm(a);
    if (/^\d+$/.test(a)) return { k: 'num', v: parseInt(a, 10), len: a.length };
    if (a === 'nửa' || (b === 'nua' && a === b)) return { k: 'nua' };
    if (a === 'mười') return { k: 'muoi10' };
    if (a === 'mươi') return { k: 'muoi' };
    if (b === 'muoi' && a === b) return { k: 'muoi?' };
    if (a === 'trăm' || (b === 'tram' && a === b)) return { k: 'tram' };
    if (a === 'chục' || (b === 'chuc' && a === b)) return { k: 'chuc' };
    if (a === 'rưỡi' || (b === 'ruoi' && a === b)) return { k: 'ruoi' };
    if (a === 'lẻ' || a === 'linh' || (b === 'le' && a === b)) return { k: 'le' };
    if (NW_SCALE.hasOwnProperty(a)) return { k: 'scale', v: NW_SCALE[a] };
    if (NW_DIGIT.hasOwnProperty(a)) return { k: 'digit', v: NW_DIGIT[a], tailOnly: NW_TAIL_ONLY[a] === true };
    return null;
  }

  function nwTokens(text) {
    var out = [];
    var re = new RegExp(NW_TOKEN_RE.source, 'gu');
    var m;
    while ((m = re.exec(text)) !== null) {
      out.push({ s: m.index, e: m.index + m[0].length, w: m[0], kind: nwKind(m[0]) });
    }
    return out;
  }

  /** Tokens i and j are separated by spaces only. */
  function nwAdj(text, toks, j) {
    return j < toks.length && j > 0 && /^\s+$/.test(text.slice(toks[j - 1].e, toks[j].s));
  }

  /** A digit 1..9 (word, or a one-digit number when allowNum) at token j, adjacent to j-1. */
  function nwUnit(text, toks, j, allowNum) {
    if (!nwAdj(text, toks, j)) return null;
    var k = toks[j].kind;
    if (!k) return null;
    if (k.k === 'digit') return k.v;
    if (allowNum && k.k === 'num' && k.len === 1 && k.v > 0) return k.v;
    return null;
  }

  function nwKindAt(text, toks, j, kind) {
    return nwAdj(text, toks, j) && toks[j].kind && toks[j].kind.k === kind;
  }

  /** Below 1000: returns { v, digits, end, word } or null. */
  function nwSmall(text, toks, i) {
    var k = toks[i].kind;
    var u;
    if (!k) return null;
    if (k.k === 'tram') {
      // Bare "trăm hai" (120), "trăm rưỡi" (150), "trăm lẻ năm" (105) — never plain "trăm" alone ("trạm xăng").
      var j0 = i + 1;
      if (nwKindAt(text, toks, j0, 'ruoi')) return { v: 150, digits: 3, end: j0 + 1, word: true };
      if (nwKindAt(text, toks, j0, 'le')) {
        u = nwUnit(text, toks, j0 + 1, true);
        if (u !== null) return { v: 100 + u, digits: 3, end: j0 + 2, word: true };
      }
      var t0 = nwAdj(text, toks, j0) ? nwSmallTens(text, toks, j0) : null;
      if (t0) return { v: 100 + t0.v, digits: 3, end: t0.end, word: true };
      u = nwUnit(text, toks, j0, true);
      if (u !== null) return { v: 100 + u * 10, digits: 3, end: j0 + 1, word: true };
      return null;
    }
    if (k.k === 'muoi10' || k.k === 'muoi?') {
      u = nwUnit(text, toks, i + 1, false);
      return u !== null ? { v: 10 + u, digits: 2, end: i + 2, word: true } : { v: 10, digits: 2, end: i + 1, word: true };
    }
    var isNum = k.k === 'num';
    if (!isNum && !(k.k === 'digit' && !k.tailOnly)) return null;
    var d = k.v;
    if (nwKindAt(text, toks, i + 1, 'tram') && d >= 1 && d <= 9 && (!isNum || k.len === 1)) {
      var h = d * 100;
      var j = i + 2;
      if (nwKindAt(text, toks, j, 'ruoi')) return { v: h + 50, digits: 3, end: j + 1, word: true };
      if (nwKindAt(text, toks, j, 'le')) {
        u = nwUnit(text, toks, j + 1, true);
        if (u !== null) return { v: h + u, digits: 3, end: j + 2, word: true };
        return { v: h, digits: 3, end: j, word: true };
      }
      var t = nwAdj(text, toks, j) ? nwSmallTens(text, toks, j) : null;
      if (t) return { v: h + t.v, digits: 3, end: t.end, word: true };
      u = nwUnit(text, toks, j, true);
      if (u !== null) return { v: h + u * 10, digits: 3, end: j + 1, word: true };
      return { v: h, digits: 3, end: j, word: true };
    }
    if (isNum) return { v: d, digits: k.len, end: i + 1, word: false };
    var tens = nwSmallTens(text, toks, i);
    if (tens) return { v: tens.v, digits: 2, end: tens.end, word: true };
    u = nwUnit(text, toks, i + 1, false);
    if (u !== null && toks[i + 1].kind.tailOnly) return { v: d * 10 + u, digits: 2, end: i + 2, word: true };
    return { v: d, digits: 1, end: i + 1, word: true };
  }

  /** "hai mươi (lăm)", "ba chục (rưỡi)", "mười (lăm)" starting at token i. */
  function nwSmallTens(text, toks, i) {
    var k = toks[i].kind;
    var u;
    if (!k) return null;
    if (k.k === 'muoi10' || k.k === 'muoi?') {
      u = nwUnit(text, toks, i + 1, false);
      return u !== null ? { v: 10 + u, end: i + 2 } : { v: 10, end: i + 1 };
    }
    if (k.k !== 'digit' || k.tailOnly) return null;
    if (nwKindAt(text, toks, i + 1, 'muoi') || nwKindAt(text, toks, i + 1, 'muoi?')) {
      u = nwUnit(text, toks, i + 2, false);
      return u !== null ? { v: k.v * 10 + u, end: i + 3 } : { v: k.v * 10, end: i + 2 };
    }
    if (nwKindAt(text, toks, i + 1, 'chuc')) {
      if (nwKindAt(text, toks, i + 2, 'ruoi')) return { v: k.v * 10 + 5, end: i + 3 };
      return { v: k.v * 10, end: i + 2 };
    }
    return null;
  }

  /** Whole number starting at token i: { v, end, small, word } or null. */
  function nwNumber(text, toks, i) {
    // "nửa triệu" = 500000, "nửa củ" = 500000, "nửa tỷ" = 500000000, "nửa trăm" = 50 (k)
    if (toks[i].kind && toks[i].kind.k === 'nua') {
      if (nwKindAt(text, toks, i + 1, 'scale')) {
        return { v: toks[i + 1].kind.v / 2, end: i + 2, small: false, word: true };
      }
      if (nwKindAt(text, toks, i + 1, 'tram')) {
        return { v: 50, end: i + 2, small: true, word: true, digits: 2 };
      }
      return null;
    }
    var total = 0;
    var last = 0;
    var word = false;
    var j = i;
    while (j < toks.length && (j === i || nwAdj(text, toks, j))) {
      var g = nwSmall(text, toks, j);
      if (!g) break;
      if (nwAdj(text, toks, g.end) && toks[g.end].kind && toks[g.end].kind.k === 'scale' &&
          (!last || toks[g.end].kind.v < last)) {
        var s = toks[g.end].kind.v;
        total += g.v * s;
        last = s;
        word = word || g.word;
        j = g.end + 1;
        if (nwKindAt(text, toks, j, 'ruoi')) { total += s / 2; word = true; j += 1; break; }
        continue;
      }
      if (last) {
        if (g.v * last / Math.pow(10, Math.min(g.digits, 3)) >= last) break;
        total += g.v * last / Math.pow(10, Math.min(g.digits, 3));
        word = true;
        j = g.end;
        break;
      }
      return { v: g.v, end: g.end, small: true, word: g.word, digits: g.digits };
    }
    if (!last) return null;
    return { v: total, end: j, small: false, word: word };
  }

  /** Rewrite Vietnamese amounts written in words to digits; other text is unchanged. */
  function numberWordsToDigits(text) {
    text = String(text);
    var toks = nwTokens(text);
    var out = '';
    var pos = 0;
    var i = 0;
    while (i < toks.length) {
      var n = toks[i].kind ? nwNumber(text, toks, i) : null;
      var prev = i > 0 && nwAdj(text, toks, i) ? toks[i - 1].w.toLowerCase() : '';
      var ok = n && n.word && n.v > 0 && n.v === Math.round(n.v) && !NW_BLOCK_PREV.hasOwnProperty(prev);
      var unitNext = false;
      if (ok && n.small) {
        var next = n.end < toks.length && /^\s*$/.test(text.slice(toks[n.end - 1].e, toks[n.end].s)) ? toks[n.end] : null;
        unitNext = Boolean(next && UNIT_MULT.hasOwnProperty(next.w.toLowerCase()));
        var endsItem = n.end >= toks.length || /^\s*[,;\n+.!?)]/.test(text.slice(toks[n.end - 1].e));
        ok = n.digits >= 2 && (unitNext || endsItem);
      }
      if (!ok) { i += 1; continue; }
      out += text.slice(pos, toks[i].s) + String(n.v) + (n.small && !unitNext ? 'k' : '');
      pos = toks[n.end - 1].e;
      i = n.end;
    }
    return out + text.slice(pos);
  }

  function parseAmount(text) {
    var t = numberWordsToDigits(String(text).normalize('NFC')).trim();
    var amts = findAmounts(t);
    if (amts.length !== 1) return null;
    var a = amts[0];
    var rest = (t.slice(0, a.start) + t.slice(a.end)).trim();
    if (rest) return null;
    if (a.sign === '-' || a.value <= 0 || a.value > MAX_AMOUNT) return null;
    return Math.round(a.value);
  }

  function kwRegex(k) {
    return new RegExp('(?<![' + WORD + '])' + Finbot.escapeRe(k) + '(?![' + WORD + '])', 'iu');
  }

  function buildRules(map) {
    var rules = [];
    Object.keys(map).forEach(function (c) {
      map[c].forEach(function (k) {
        rules.push([k, c, kwRegex(k)]);
      });
    });
    rules.sort(function (a, b) { return b[0].length - a[0].length; });
    return rules;
  }

  /**
   * Vietnamese words that become ambiguous once accents are stripped ("sữa"/"sửa", "vở"/"vỏ",
   * "chợ"/"cho", "quán"/"quần"), so they are matched on the accented text only. Brand names and
   * loanwords (kfc, grab, cafe) stay plain keywords. Accented keywords win ties against plain
   * keywords of the same length ("quán nhậu" is a meal, not entertainment).
   */
  var ACCENTED_KEYWORDS = {
    an_uong: ['quán', 'chè', 'ốc', 'ăn', 'cơm', 'phở', 'bún', 'miến', 'cháo', 'bánh', 'chợ', 'rau', 'thịt', 'cá',
      'trứng', 'gạo', 'lẩu', 'nướng', 'xôi', 'mì', 'mỳ', 'súp', 'sữa chua'],
    do_uong: ['trà'],
    di_chuyen: ['phà', 'xăng', 'tàu'],
    suc_khoe: ['thuốc', 'khám', 'răng'],
    giao_duc: ['sách', 'học', 'lớp', 'bút', 'vở'],
    gia_dinh: ['sữa', 'bỉm', 'tã', 'con'],
    mua_sam: ['quần', 'áo', 'giày', 'dép', 'túi', 'son', 'quạt', 'mua', 'thảm', 'ghế', 'chăn', 'gối', 'nệm', 'rèm'],
    giai_tri: ['phim', 'nhậu', 'bia', 'rượu'],
    qua_tang: ['quà', 'tặng'],
    tiet_kiem: ['vàng', 'quỹ']
  };

  function buildAccentedRules(map) {
    return buildRules(map).map(function (r) { return [r[0], r[1], r[2], true]; });
  }

  var _EXP_RULES = buildAccentedRules(ACCENTED_KEYWORDS).concat(buildRules(KEYWORDS))
    .sort(function (a, b) { return b[0].length - a[0].length; });
  var _INC_RULES = buildRules(INCOME_KEYWORDS);
  var _INC_ACCENTED = new RegExp(
    '(?<![' + WORD + '])(lương|thưởng|thu nhập|thu|nhận|được cho|được trả|duoc tra|trả lại|tra lai|' +
    'bán đồ|ban do|bán lại|ban lai|lì xì|hoàn tiền|cashback|cổ tức|' +
    'tiền lãi|lãi tiết kiệm|hoa hồng|freelance|bonus|luong|thuong)(?![' + WORD + '])',
    'iu'
  );

  // A utility word alone is not a bill ("điện 300k", "bàn chải điện", "mang về"); with a month it is
  // ("điện t9", "điện tháng 9", "nước t10"). Matched on the unaccented text.
  var BILL_PERIOD_RE = new RegExp(
    '(?<![' + WORD + '])(?:dien|nuoc|mang|gas)\\s+(?:t|thang\\s*)\\d{1,2}(?![' + WORD + '])', 'u'
  );

  function categorize(desc, income) {
    var n = norm(desc);
    var raw = String(desc).normalize('NFC').toLowerCase();
    if (!income && BILL_PERIOD_RE.test(n)) return 'hoa_don';
    var rules = income ? _INC_RULES : _EXP_RULES;
    for (var i = 0; i < rules.length; i++) {
      if (rules[i][2].test(rules[i][3] ? raw : n)) return rules[i][1];
    }
    return income ? 'thu_khac' : 'khac';
  }

  function isIncomeText(text) {
    var t = String(text).normalize('NFC').toLowerCase();
    return _INC_ACCENTED.test(t) || FX_SELL_RE.test(t);
  }

  function Entry(amount, income, category, note) {
    this.amount = amount;
    this.income = income;
    this.category = category;
    this.note = note;
  }

  function ParseError(code, detail) {
    this.name = 'ParseError';
    this.message = code;
    this.code = code;
    this.detail = detail || '';
  }
  ParseError.prototype = Object.create(Error.prototype);
  ParseError.prototype.constructor = ParseError;

  /** Text around the amount, minus a "giá" / "với giá" / "giá là" right before it ("bàn chải giá 3tr9" -> "bàn chải"). */
  function noteAround(text, a) {
    var before = text.slice(0, a.start), after = text.slice(a.end);
    var cut = before.replace(PRICE_WORD_RE, ' ');
    if ((cut + after).trim()) before = cut;
    return Finbot.stripChars((before + ' ' + after).replace(/\s+/g, ' '), ' -:,.+');
  }

  /** A finished note minus a trailing price word ("bàn chải giá" -> "bàn chải"); a lone "giá" stays. */
  function dropPriceWord(note) {
    var cut = Finbot.stripChars(String(note).replace(PRICE_WORD_RE, ' '), ' -:,.+');
    return cut || String(note);
  }

  function parseEntry(text) {
    if (!text || !String(text).trim()) return null;
    text = String(text).normalize('NFC').trim();
    var a = pickAmount(text);
    if (a === null) return null;
    if (a.value <= 0) throw new ParseError('zero');
    if (a.value > MAX_AMOUNT) throw new ParseError('too_large');
    var note = noteAround(text, a);
    var income;
    if (a.sign === '+') income = true;
    else if (a.sign === '-') income = false;
    else income = isIncomeText(note) || /^\+/.test(text.replace(/^\s+/, ''));
    var cat = categorize(note, income);
    if (!note) note = CATEGORIES[cat][0];
    return new Entry(Math.round(a.value), income, cat, note.slice(0, 200));
  }

  var REL_DAY_RE = /(?<![\p{L}\p{N}])(?:h[oô]m\s+(kia|qua|nay)|(?:sáng|sang|trưa|trua|chiều|chieu|tối|toi|đêm|dem)\s+(qua)|ng[aà]y\s+(mai))(?![\p{L}\p{N}])/giu;
  var REL_DAY_OFFSET = { kia: -2, qua: -1, nay: 0, mai: 1 };
  var NUM_DAY_RE = /(?<![\p{L}\p{N}\/.,])(?:ng[aà]y\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\p{L}\p{N}\/])/giu;

  /**
   * Find the transaction day in a message: "hôm qua", "tối qua", "hôm kia", "hôm nay", "18/11", "5/11/2025".
   * A day/month without a year more than 31 days ahead of `today` belongs to last year.
   * Returns { text (date words removed), day (yyyy-mm-dd or null) }; throws ParseError on an
   * impossible date ("31/02"), a future date ("ngày mai", future dd/mm), or two different dates in one message.
   */
  function extractDay(text, today) {
    var days = [];
    var out = String(text).replace(REL_DAY_RE, function (all, rel, partQua, mai) {
      if (mai) throw new ParseError('future_date', all.trim());
      var key = (rel || partQua).toLowerCase();
      days.push(today.add({ days: REL_DAY_OFFSET[key] }).isoDate());
      return ' ';
    }).replace(NUM_DAY_RE, function (all, d, m, y) {
      var dd = +d, mm = +m, yy = y ? (y.length === 2 ? 2000 + +y : +y) : today.y;
      var valid = function () { return mm >= 1 && mm <= 12 && dd >= 1 && dd <= Finbot.monthRange(yy, mm); };
      if (!y && valid() && new Finbot.TzDate(yy, mm, dd).cmp(today.add({ days: 31 })) > 0) yy -= 1;
      if (!valid()) throw new ParseError('bad_date', all.trim());
      var cand = new Finbot.TzDate(yy, mm, dd);
      if (cand.cmp(today) > 0) throw new ParseError('future_date', all.trim());
      days.push(cand.isoDate());
      return ' ';
    });
    var uniq = days.filter(function (v, i) { return days.indexOf(v) === i; });
    if (uniq.length > 1) throw new ParseError('multi_date');
    return { text: out.replace(/\s+/g, ' ').trim(), day: uniq.length ? uniq[0] : null };
  }

  var SPLIT_RE = /\s*[;\n]\s*|\s*,(?!\d)\s*|(?<=\S)\s*\+\s*(?=[^\d\s+])/gu;

  /** Split "grab 20k, cơm 40k" / "bún 45k + trà 10k" into items; "1,5tr" and "+500k" stay whole. */
  function splitItems(text) {
    return splitSpans(text).map(function (sp) { return sp.text; });
  }

  /** Like splitItems, but each item keeps its offsets so merged neighbours keep their original separators. */
  function splitSpans(text) {
    text = String(text);
    var out = [], last = 0, m;
    var re = new RegExp(SPLIT_RE.source, 'gu');
    while ((m = re.exec(text)) !== null) {
      if (m[0] === '') { re.lastIndex++; continue; }
      out.push({ start: last, end: m.index });
      last = m.index + m[0].length;
    }
    out.push({ start: last, end: text.length });
    return out.map(function (sp) {
      return { start: sp.start, end: sp.end, text: text.slice(sp.start, sp.end).trim() };
    }).filter(function (sp) { return sp.text; });
  }

  /** True when an item carries real money (unit, thousands, or a bare price), not just a quantity like "2 thảm". */
  function hasMoney(it) {
    return vndAmounts(it).some(function (a) { return !a.qty; });
  }

  /**
   * Items with no money of their own are merged into the previous item that has some (or the next one
   * when they come first), so "mua 2 thảm + mỳ gói 165k" stays ONE entry of 165.000đ and the note keeps
   * the whole sentence. Items that each carry their own amount stay separate ("cafe 30k + bánh mì 20k").
   */
  function mergeAmountless(text, spans) {
    var groups = [];
    var pending = null;
    spans.forEach(function (sp) {
      if (hasMoney(sp.text)) {
        if (pending) { sp = { start: pending.start, end: sp.end }; pending = null; }
        groups.push({ start: sp.start, end: sp.end });
      } else if (groups.length) {
        groups[groups.length - 1].end = sp.end;
      } else {
        pending = pending ? { start: pending.start, end: sp.end } : { start: sp.start, end: sp.end };
      }
    });
    return groups.map(function (g) { return text.slice(g.start, g.end).trim(); });
  }

  /**
   * Parse a whole free-text message into one or more entries plus the transaction day.
   * Returns null when there is no amount at all (caller may fall back to Gemini). Foreign-currency
   * amounts are never converted: with no VND amount beside them the message is rejected ("foreign").
   * A bare number right before an item name is a quantity, never money ("mua 2 thảm chùi chân").
   * Throws ParseError: zero, too_large, bad_date, multi_date, foreign, multi_amount.
   */
  function parseMessage(text, today) {
    if (!text || !String(text).trim()) return null;
    text = numberWordsToDigits(String(text).normalize('NFC')).trim();
    var d = extractDay(text, today);
    var spans = splitSpans(d.text);
    var items = spans.map(function (sp) { return sp.text; });
    if (!items.some(hasMoney)) {
      var fx = foreignSpans(d.text);
      if (fx.length) {
        if (SELL_WORD_RE.test(d.text)) throw new ParseError('foreign_sell', fx[0].raw);
        throw new ParseError('foreign', fx[0].raw);
      }
      return null;
    }
    if (!items.every(hasMoney)) items = mergeAmountless(d.text, spans);
    var entries = items.map(function (it) {
      var amts = vndAmounts(it);
      var explicit = amts.filter(function (a) { return a.explicit; });
      if (explicit.length > 1 && pricedAmounts(it, amts).length !== 1) throw new ParseError('multi_amount');
      return parseEntry(it);
    });
    return { entries: entries, day: d.day };
  }

  // Food/drink are essential unless ONE expense is above the threshold (An, 17/11/2026:
  // "ăn uống trên 3tr thì sẽ là xa xỉ"). Other categories use the CATEGORIES flag.
  var LUX_AMOUNT_RULES = { an_uong: 3000000, do_uong: 3000000 };
  // Shopping is luxury only from 1.000.000đ up (An, 28/11/2026: a 165k doormat is not "xa xỉ").
  var LUX_MIN_RULES = { mua_sam: 1000000 };

  // Groceries are ALWAYS essential, whatever the amount (An, 17/11/2026): market/supermarket
  // runs and food bought to cook. Matched on the accent-stripped note with word boundaries.
  // Bare "cho" is NOT used unaccented (it also means "for/give": "ăn tối cho mẹ").
  var GROCERY_ACCENTED_RE = /(^|[^\p{L}\p{N}])chợ($|[^\p{L}\p{N}])/u;
  // Supermarket / grocery-store runs (ignored if the note is clearly a meal there, e.g. "ăn tối Aeon").
  var GROCERY_STORES = [
    'sieu thi', 'bach hoa xanh', 'bach hoa', 'bhx', 'co\\.? ?op ?mart', 'co\\.?op ?food', 'co\\.?op',
    'winmart\\+?', 'vinmart\\+?', 'lotte mart', 'aeon', 'emart', 'mm mega', 'mega market',
    'big c', 'go mart', 'kingfoodmart', 'satra', 'cho dau moi'
  ];
  var STORE_RE = new RegExp('(?:^|[^a-z0-9])(?:' + GROCERY_STORES.join('|') + ')(?:$|[^a-z0-9])');
  // Unaccented "tiền chợ / đi chợ": only at the end or before tháng/a number/Eco/Tết, so
  // "tiền cho con", "đi cho vui" are not caught.
  var CHO_PLAIN_RE = /(?:^|[^a-z0-9])(?:tien|di) cho(?:$| thang| [0-9]| eco| tet)/;
  // Weak cues: food bought to cook, unless the note is clearly a meal out / delivery.
  var GROCERY_FOOD = ['do an', 'thuc pham', 'do nau', 'nau an', 'mua ve nau', 'rau cu', 'mua rau', 'thit ca'];
  var FOOD_RE = new RegExp('(?:^|[^a-z0-9])(?:' + GROCERY_FOOD.join('|') + ')(?:$|[^a-z0-9])');
  var MEAL_OUT_RE = /(?:^|[^a-z0-9])(?:grab ?food|grab|shopee ?food|baemin|be ?food|gojek|now|dat|ship|giao|nha hang|quan|buffet|tiec|lau|nuong|an trua|an toi|an sang)(?:$|[^a-z0-9])/;

  /** True when an expense note describes a grocery run / food bought to cook. */
  function isGrocery(note) {
    if (note === null || note === undefined || note === '') return false;
    var raw = String(note).normalize('NFC').toLowerCase();
    var n = norm(note);
    if (GROCERY_ACCENTED_RE.test(raw) || CHO_PLAIN_RE.test(n)) return true;
    return (STORE_RE.test(n) || FOOD_RE.test(n)) && !MEAL_OUT_RE.test(n);
  }

  /** Default luxury for a category + amount (+ note) when the row has no explicit override. */
  function isLuxury(category, amount, note) {
    if (Object.prototype.hasOwnProperty.call(LUX_AMOUNT_RULES, category)) {
      if (isGrocery(note)) return false;
      return Number(amount) > LUX_AMOUNT_RULES[category];
    }
    if (Object.prototype.hasOwnProperty.call(LUX_MIN_RULES, category)) return Number(amount) >= LUX_MIN_RULES[category];
    var cat = CATEGORIES[category];
    return !!(cat && cat[2]);
  }

  /** Luxury for a stored tx row: expense only; an explicit luxury value set on the row wins. */
  function rowIsLuxury(row) {
    if (!row || row.kind !== 'expense') return false;
    if (row.luxury !== null && row.luxury !== undefined && row.luxury !== '') return !!Number(row.luxury);
    return isLuxury(row.category, row.amount, row.note);
  }

  function fmtVnd(n) {
    n = Math.round(Number(n));
    var sign = n < 0 ? '-' : '';
    var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return sign + s + 'đ';
  }

  return {
    MAX_AMOUNT: MAX_AMOUNT,
    UNIT_MULT: UNIT_MULT,
    CATEGORIES: CATEGORIES,
    KEYWORDS: KEYWORDS,
    INCOME_KEYWORDS: INCOME_KEYWORDS,
    ACCENTED_KEYWORDS: ACCENTED_KEYWORDS,
    stripAccents: stripAccents,
    norm: norm,
    findAmounts: findAmounts,
    pickAmount: pickAmount,
    parseAmount: parseAmount,
    categorize: categorize,
    isIncomeText: isIncomeText,
    Entry: Entry,
    ParseError: ParseError,
    parseEntry: parseEntry,
    noteAround: noteAround,
    dropPriceWord: dropPriceWord,
    extractDay: extractDay,
    splitItems: splitItems,
    splitSpans: splitSpans,
    parseMessage: parseMessage,
    numberWordsToDigits: numberWordsToDigits,
    LUX_AMOUNT_RULES: LUX_AMOUNT_RULES,
    LUX_MIN_RULES: LUX_MIN_RULES,
    isGrocery: isGrocery,
    isLuxury: isLuxury,
    rowIsLuxury: rowIsLuxury,
    fmtVnd: fmtVnd
  };
})();
