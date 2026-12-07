/**
 * Google Sheet layout — mirrors SHEET_SCHEMA.md / finbot/sheet_schema.py.
 * The bot never writes A:F of "Kế hoạch tài chính".
 */
var Finbot = Finbot || {};

Finbot.Schema = (function () {
  var P = null;
  function parsing() { return P || (P = Finbot.Parsing); }

  var TAB_INCOME = 'Thu';
  var TAB_EXPENSE = 'Chi';
  var TAB_BUDGET = 'Ngân sách';
  var TAB_REMINDER = 'Nhắc hẹn';
  var PLAN_SHEET = 'Kế hoạch tài chính';
  var REPORT_SHEET = 'Báo cáo';
  var TABS = [TAB_INCOME, TAB_EXPENSE, TAB_BUDGET, TAB_REMINDER];
  var SHEET_ID_FLOOR = Finbot.SHEET_ID_FLOOR;
  var HOME = 'Sinh hoạt', BIZ = 'Kinh doanh';
  var SPACE_HOME = 'SH', SPACE_BIZ = 'KD', SPACE_REMINDER = 'NH';
  var SOURCE_BOT = 'Bot';
  var _COMMON_HEAD = ['Mã', 'Ngày', 'Nhóm', 'Loại', 'Số tiền', 'Danh mục'];
  var _COMMON_TAIL = ['Nội dung', 'Người nhập', 'Ngành hàng', 'Thương hiệu', 'Loại hàng', 'Sản phẩm', 'Mã món', 'SL', 'Nguồn'];
  var COLUMNS = {};
  COLUMNS[TAB_INCOME] = _COMMON_HEAD.concat(_COMMON_TAIL);
  COLUMNS[TAB_EXPENSE] = _COMMON_HEAD.concat(['Thiết yếu']).concat(_COMMON_TAIL);
  COLUMNS[TAB_BUDGET] = ['Danh mục', 'Ngân sách tháng'];
  COLUMNS[TAB_REMINDER] = ['ID', 'Lặp lại', 'Ngày', 'Nội dung', 'Số tiền', 'Danh mục', 'Người nhập', 'Trạng thái'];

  var KIND_LABEL = { expense: 'Chi tiêu', income: 'Thu nhập', biz_rev: 'Doanh thu', biz_cost: 'Chi phí' };
  var LABEL_KIND = {};
  Object.keys(KIND_LABEL).forEach(function (k) { LABEL_KIND[KIND_LABEL[k].toLowerCase()] = k; });
  var BIZ_KINDS = ['biz_rev', 'biz_cost'];
  var HOME_KINDS = ['expense', 'income'];
  var TOTAL_BUDGET_KEY = 'tổng';
  var LUX = 'Xa xỉ', ESS = 'Thiết yếu';
  var ON = 'Đang bật', OFF = 'Đã tắt';

  function tabForKind(kind) {
    return (kind === 'income' || kind === 'biz_rev') ? TAB_INCOME : TAB_EXPENSE;
  }
  function groupForKind(kind) {
    return BIZ_KINDS.indexOf(kind) >= 0 ? BIZ : HOME;
  }
  function spaceForKind(kind) {
    return BIZ_KINDS.indexOf(kind) >= 0 ? SPACE_BIZ : SPACE_HOME;
  }
  function kindsInSpace(space) {
    return space === SPACE_BIZ ? BIZ_KINDS : HOME_KINDS;
  }
  function rowKey(kind, sheetId) {
    return spaceForKind(kind) + '-' + Number(sheetId);
  }
  function parseRowKey(key) {
    var s = String(key || '').trim().toUpperCase();
    var i = s.indexOf('-');
    if (i < 0) return null;
    var space = s.slice(0, i), num = s.slice(i + 1);
    if ((space === SPACE_HOME || space === SPACE_BIZ) && /^\d+$/.test(num)) return [space, parseInt(num, 10)];
    return null;
  }

  function catToSheet() {
    var m = {}, cats = parsing().CATEGORIES;
    Object.keys(cats).forEach(function (k) { m[k] = cats[k][0].toLowerCase(); });
    return m;
  }
  function sheetToCat() {
    var m = {}, cts = catToSheet();
    Object.keys(cts).forEach(function (k) { m[cts[k]] = k; });
    m['sức khoẻ'] = 'suc_khoe';
    m['hoá đơn & nhà ở'] = 'hoa_don';
    return m;
  }
  function categoryLabel(key) {
    var cts = catToSheet();
    return cts[key] || String(key || 'khác').toLowerCase();
  }
  function categoryKey(label, fallbackText, income) {
    var k = sheetToCat()[String(label || '').trim().toLowerCase()];
    return k || parsing().categorize(fallbackText || '', !!income);
  }

  var ITEM_TYPES = [
    ['artisan', 'artisan'], ['keycap', 'keycap'], ['bàn phím', 'keyboard'],
    ['keyboard', 'keyboard'], ['switch', 'switch'], ['đồng hồ', 'đồng hồ'], ['watch', 'đồng hồ']
  ];

  function itemTypeOf(text) {
    var n = ' ' + Finbot.Brands.normAlias(text) + ' ';
    for (var i = 0; i < ITEM_TYPES.length; i++) {
      if (n.indexOf(' ' + Finbot.Brands.normAlias(ITEM_TYPES[i][0]) + ' ') >= 0) return ITEM_TYPES[i][1];
    }
    return '';
  }

  function itemTypeSector() {
    var B = Finbot.Brands;
    return { artisan: B.ARTISAN, keycap: B.KEYBOARD, keyboard: B.KEYBOARD, switch: B.KEYBOARD, 'đồng hồ': B.TECH };
  }

  function bizDetails(text, book) {
    var B = Finbot.Brands;
    var brand = book.match(text, [B.RETAIL]);
    var item = itemTypeOf(text);
    if (!item && brand && brand.subsector === 'Keycap') item = 'keycap';
    var sector = itemTypeSector()[item] || (brand ? brand.sector : B.OTHER_SECTOR);
    return [sector, brand ? brand.name : '', item];
  }

  function txRow(tx, author, luxury) {
    var kind = tx.kind;
    var biz = BIZ_KINDS.indexOf(kind) >= 0;
    var v = {
      'Mã': rowKey(kind, tx.sheet_id),
      'Ngày': tx.day,
      'Nhóm': groupForKind(kind),
      'Loại': KIND_LABEL[kind],
      'Số tiền': Math.round(Number(tx.amount)),
      'Danh mục': biz ? '' : categoryLabel(tx.category),
      'Thiết yếu': biz ? '' : (luxury && kind === 'expense' ? LUX : ESS),
      'Nội dung': tx.note || '',
      'Người nhập': author || '',
      'Ngành hàng': biz ? (tx.biz_category || Finbot.Brands.OTHER_SECTOR) : '',
      'Thương hiệu': biz ? (tx.brand || '') : '',
      'Loại hàng': biz ? (tx.item_type || '') : '',
      'Sản phẩm': biz ? (tx.product || '') : '',
      'Mã món': biz ? (tx.item_key || '') : '',
      'SL': (!biz || tx.qty === null || tx.qty === undefined) ? '' : Math.round(Number(tx.qty)),
      'Nguồn': SOURCE_BOT
    };
    return COLUMNS[tabForKind(kind)].map(function (c) { return v[c]; });
  }

  function budgetRow(categoryKeyOrTotal, amount) {
    var total = categoryKeyOrTotal === null || categoryKeyOrTotal === undefined || categoryKeyOrTotal === TOTAL_BUDGET_KEY;
    var key = total ? TOTAL_BUDGET_KEY : categoryLabel(categoryKeyOrTotal);
    return [key, amount ? Math.round(Number(amount)) : ''];
  }

  function reminderRow(rem, author, active) {
    var monthly = !!rem.day_of_month;
    var cat = parsing().categorize(rem.content, false);
    return [
      rem.sheet_id,
      monthly ? 'Hằng tháng' : 'Một lần',
      monthly ? Number(rem.day_of_month) : rem.once_date,
      rem.content,
      rem.amount ? Math.round(Number(rem.amount)) : '',
      cat !== 'khac' ? categoryLabel(cat) : '',
      author || '',
      active ? ON : OFF
    ];
  }

  var TARGETS = {
    'Thu': { sheet: TAB_INCOME, col: 1, width: 15, headerRows: 1, dateCol: 1 },
    'Chi': { sheet: TAB_EXPENSE, col: 1, width: 16, headerRows: 1, dateCol: 1 },
    'Ngân sách': { sheet: PLAN_SHEET, col: 8, width: 2, headerRows: 2 },
    'Nhắc hẹn': { sheet: PLAN_SHEET, col: 14, width: 8, headerRows: 2 }
  };

  return {
    TAB_INCOME: TAB_INCOME, TAB_EXPENSE: TAB_EXPENSE, TAB_BUDGET: TAB_BUDGET, TAB_REMINDER: TAB_REMINDER,
    PLAN_SHEET: PLAN_SHEET, REPORT_SHEET: REPORT_SHEET, TABS: TABS, SHEET_ID_FLOOR: SHEET_ID_FLOOR,
    HOME: HOME, BIZ: BIZ, SPACE_HOME: SPACE_HOME, SPACE_BIZ: SPACE_BIZ, SPACE_REMINDER: SPACE_REMINDER,
    SOURCE_BOT: SOURCE_BOT, COLUMNS: COLUMNS, KIND_LABEL: KIND_LABEL, LABEL_KIND: LABEL_KIND,
    BIZ_KINDS: BIZ_KINDS, HOME_KINDS: HOME_KINDS, TOTAL_BUDGET_KEY: TOTAL_BUDGET_KEY,
    LUX: LUX, ESS: ESS, ON: ON, OFF: OFF, TARGETS: TARGETS,
    tabForKind: tabForKind, groupForKind: groupForKind, spaceForKind: spaceForKind,
    kindsInSpace: kindsInSpace, rowKey: rowKey, parseRowKey: parseRowKey,
    categoryLabel: categoryLabel, categoryKey: categoryKey,
    itemTypeOf: itemTypeOf, bizDetails: bizDetails,
    txRow: txRow, budgetRow: budgetRow, reminderRow: reminderRow
  };
})();
