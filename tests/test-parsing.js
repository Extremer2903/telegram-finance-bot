'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { loadFinbot } = require('./load');

const { ctx } = loadFinbot();
const P = ctx.Finbot.Parsing;

describe('amounts', () => {
  const cases = {
    '50k': 50000, '50K': 50000, '35.000': 35000, '35,000': 35000, '1.500.000': 1500000, '15tr': 15000000,
    '15 triệu': 15000000, '1,5tr': 1500000, '1.5tr': 1500000, '2tr5': 2500000, '1tr25': 1250000,
    '3 củ': 3000000, '3cu': 3000000, '500 nghìn': 500000, '500 ngàn': 500000, '2 tỷ': 2000000000,
    '30': 30000, '150.000đ': 150000, '150000vnd': 150000, '2k5': 2500, '1.234,5k': 1234500,
    '999999': 999999, '1000': 1000, '28tr6': 28600000
  };
  for (const [s, v] of Object.entries(cases)) {
    it('parseAmount ' + JSON.stringify(s), () => {
      assert.equal(P.parseAmount(s), v);
    });
  }
  for (const s of ['', 'abc', '0', '0k', '-', '5tr abc', '1.2.3.4x', '10000 tỷ', 'k', 'tr5']) {
    it('invalid ' + JSON.stringify(s), () => {
      assert.equal(P.parseAmount(s), null);
    });
  }
  it('fmtVnd', () => {
    assert.equal(P.fmtVnd(1500000), '1.500.000đ');
    assert.equal(P.fmtVnd(0), '0đ');
    assert.equal(P.fmtVnd(-2500), '-2.500đ');
    assert.equal(P.fmtVnd(999.6), '1.000đ');
  });
});

describe('entries', () => {
  function check(text, amount, income, cat) {
    const e = P.parseEntry(text);
    assert.ok(e, text);
    assert.deepEqual([e.amount, e.income, e.category], [amount, income, cat], text);
    return e;
  }
  it('examples', () => {
    check('ăn trưa 50k', 50000, false, 'an_uong');
    check('cafe 35.000', 35000, false, 'do_uong');
    check('lương +15tr', 15000000, true, 'luong');
    check('+2tr thưởng', 2000000, true, 'thuong');
    check('thu 500k tiền nhà cho thuê', 500000, true, 'thu_khac');
    check('nhận lì xì 200k', 200000, true, 'thu_khac');
  });
  it('FX sale sentence is income 28.6 triệu thu_khac', () => {
    check('bán 1200 đô Úc và 250 đô Mỹ, nhận về 28tr6', 28600000, true, 'thu_khac');
  });
  const cats = [
    ['đổ xăng 80k', 'di_chuyen'], ['grab 45k', 'di_chuyen'], ['sửa xe 300k', 'di_chuyen'],
    ['tiền điện 600k', 'hoa_don'], ['tiền nhà 5tr', 'hoa_don'], ['internet 220k', 'hoa_don'],
    ['thuốc cảm 60k', 'suc_khoe'], ['khám răng 500k', 'suc_khoe'], ['học phí 3tr', 'giao_duc'],
    ['sữa bột cho con 700k', 'gia_dinh'], ['mua áo 300k', 'mua_sam'], ['shopee 250k', 'mua_sam'],
    ['xem phim cgv 180k', 'giai_tri'], ['nhậu 400k', 'giai_tri'], ['cắt tóc 80k', 'lam_dep'],
    ['đám cưới 500k', 'qua_tang'], ['trà sữa 45k', 'do_uong'], ['phở 45k', 'an_uong'],
    ['xyz linh tinh 10k', 'khac'], ['an trua 40k', 'an_uong'], ['tien dien 500k', 'hoa_don'],
    ['gửi tiết kiệm 5tr', 'tiet_kiem'], ['ĐỔ XĂNG 50K', 'di_chuyen'],
    ['trả nợ 5tr', 'tra_no'], ['Trả nợ 13.311.000', 'tra_no'], ['trả góp xe 2tr', 'tra_no'],
    ['trả nợ cho chồng 49tr', 'tra_no'], ['nợ tháng 03 13tr', 'tra_no'],
    ['tiền nợ tháng 06 13tr', 'tra_no'], ['lãi vay 1tr', 'tra_no'],
    ['trả tiền thực phẩm 3tr', 'khac'],
    ['thanh toán thẻ 2tr', 'tra_no'], ['Thanh toán thẻ tín dụng HSBC 75.1tr', 'tra_no'],
    ['thanh toán đóng thẻ Shinhan 62.3tr', 'tra_no'], ['đóng thẻ 5tr', 'tra_no'],
    ['thanh toán tiền điện 600k', 'hoa_don'], ['mua thẻ điện thoại 100k', 'mua_sam'],
    ['tập thể hình 300k', 'suc_khoe'], ['đóng thuế 1tr', 'khac']
  ];
  for (const [text, cat] of cats) {
    it('category ' + text, () => {
      assert.equal(P.parseEntry(text).category, cat);
    });
  }
  it('luxury flags', () => {
    const lux = Object.keys(P.CATEGORIES).filter((k) => P.CATEGORIES[k][2]).sort();
    assert.deepEqual(lux, ['giai_tri', 'lam_dep']); // mua_sam is luxury only from 1.000.000đ (LUX_MIN_RULES)
  });
  it('sign overrides and false income cues', () => {
    assert.equal(P.parseEntry('lương -200k phạt').income, false);
    assert.equal(P.parseEntry('+300k bán đồ cũ').income, true);
    assert.equal(P.parseEntry('thú cưng 200k').income, false);
    assert.equal(P.parseEntry('thuê xe 200k').income, false);
    assert.equal(P.parseEntry('thuốc 20k').income, false);
  });
  it('multiple numbers prefers unit', () => {
    const e = check('mua 2 cái áo 300k', 300000, false, 'mua_sam');
    assert.match(e.note, /2 cái áo/);
    check('ăn 5/10 50k', 50000, false, 'an_uong');
  });
  it('no amount', () => {
    for (const t of ['hello', '', '   ', 'ăn trưa', 'iphone15', '2h chiều', '🙂🙂', 'abc12']) {
      assert.equal(P.parseEntry(t), null, t);
    }
  });
  it('zero and huge', () => {
    assert.throws(() => P.parseEntry('ăn 0k'), (e) => e.code === 'zero');
    assert.throws(() => P.parseEntry('mua nhà 5000 tỷ'), (e) => e.code === 'too_large');
    assert.equal(P.parseEntry('mua nhà 1000 tỷ').amount, 1000000000000);
  });
  it('unicode NFD and emoji', () => {
    const nfd = 'ăn trưa 50k 🍜'.normalize('NFD');
    const e = P.parseEntry(nfd);
    assert.deepEqual([e.amount, e.category], [50000, 'an_uong']);
    assert.equal(P.parseEntry('lương\t+15tr\n').amount, 15000000);
  });
  it('note default and truncate', () => {
    assert.equal(P.parseEntry('50k').note, 'Khác');
    assert.equal(P.parseEntry('+50k').note, 'Thu nhập khác');
    assert.ok(P.parseEntry('a'.repeat(1000) + ' 50k').note.length <= 200);
  });
});

describe('categories: common food, drink and travel (QA 21/11/2026)', () => {
  const cases = {
    'đi từ sân bay về khách sạn': 'di_chuyen', 'súp cua': 'an_uong', 'bò kho': 'an_uong', 'gỏi cuốn': 'an_uong',
    'chả giò': 'an_uong', 'hải sản': 'an_uong', 'gà rán': 'an_uong', 'sushi': 'an_uong', 'buffet': 'an_uong',
    'sữa chua': 'an_uong', 'chè': 'an_uong', 'ốc': 'an_uong', 'trà': 'do_uong', 'trà đào': 'do_uong',
    'nước suối': 'do_uong', 'bạc xỉu': 'do_uong', 'xe khách': 'di_chuyen', 'phí cao tốc': 'di_chuyen',
    'thay lốp': 'di_chuyen', 'xe điện': 'di_chuyen', 'phà': 'di_chuyen',
    // must not move
    'mua nệm': 'mua_sam', 'trả nợ': 'tra_no', 'lớp học vẽ': 'giao_duc', 'đặt phòng khách sạn': 'giai_tri',
    'tiền điện': 'hoa_don', 'sữa bột cho bé': 'gia_dinh',
  };
  for (const [text, cat] of Object.entries(cases)) {
    it(text, () => assert.equal(P.categorize(text, false), cat));
  }
});

describe('amounts written in words', () => {
  const today = new ctx.Finbot.TzDate(2026, 11, 22);
  const conv = {
    'phở năm mươi nghìn': 'phở 50000', 'hai trăm rưỡi': '250k', '1 triệu 2': '1200000', 'ba chục': '30k',
    'mười lăm nghìn': '15000', 'cafe hai mươi lăm nghìn': 'cafe 25000', 'một triệu hai trăm năm mươi nghìn': '1250000',
    'hai triệu rưỡi': '2500000', 'hai triệu hai': '2200000', 'hai triệu ba trăm': '2300000', 'hai lăm nghìn': '25000',
    'hai mốt nghìn': '21000', 'một trăm lẻ năm nghìn': '105000', 'tiền nhà 3 triệu rưỡi': 'tiền nhà 3500000',
    'pho nam muoi nghin': 'pho 50000', 'hai tram ruoi': '250k', 'một tỷ rưỡi': '1500000000', 'ba trăm năm': '350k',
    'hai nghìn rưỡi': '2500', 'năm mươi k': '50 k', 'năm trăm đồng': '500 đồng', '1 nghìn 2': '1200',
    'chín mươi chín nghìn': '99000', 'grab hai chục, cơm bốn chục': 'grab 20k, cơm 40k'
  };
  for (const [s, v] of Object.entries(conv)) {
    it('rewrites ' + JSON.stringify(s), () => assert.equal(P.numberWordsToDigits(s), v));
  }
  const keep = [
    'tháng mười hai tiền điện 500k', 'mười hai cái bánh 50k', 'năm nay 2 triệu', 'tư vấn 500k', 'ba', 'năm',
    'tram xang 200k', 'sau 2 triệu', 've may bay 2 triệu', '5 triệu', '1tr2', '50k', 'lớp mười hai 300k', 'ba mươi tuổi'
  ];
  for (const s of keep) {
    it('keeps ' + JSON.stringify(s), () => assert.equal(P.numberWordsToDigits(s), s));
  }
  const amounts = {
    'năm mươi nghìn': 50000, 'hai trăm rưỡi': 250000, '1 triệu 2': 1200000, 'ba chục': 30000, 'mười lăm nghìn': 15000
  };
  for (const [s, v] of Object.entries(amounts)) {
    it('parseAmount ' + JSON.stringify(s), () => assert.equal(P.parseAmount(s), v));
  }
  it('parseMessage keeps the note and category', () => {
    const r = P.parseMessage('phở năm mươi nghìn', today);
    assert.equal(r.entries.length, 1);
    assert.equal(r.entries[0].amount, 50000);
    assert.equal(r.entries[0].note, 'phở');
    assert.equal(r.entries[0].category, 'an_uong');
  });
  it('parseMessage splits several word amounts', () => {
    const r = P.parseMessage('grab hai chục, cơm bốn chục', today);
    assert.equal(JSON.stringify(r.entries.map((e) => e.amount)), '[20000,40000]');
  });
  it('parseMessage with a date and words', () => {
    const r = P.parseMessage('hôm qua tiền điện 1 triệu 2', today);
    assert.equal(r.day, '2026-11-21');
    assert.equal(r.entries[0].amount, 1200000);
  });
  it('a December bill keeps one amount', () => {
    const r = P.parseMessage('tháng mười hai tiền điện 500k', today);
    assert.equal(r.entries.length, 1);
    assert.equal(r.entries[0].amount, 500000);
  });
});

describe('bills vs appliances, and the amount after "giá"', () => {
  const today = new ctx.Finbot.TzDate(2026, 11, 22);
  const one = (t) => {
    const r = P.parseMessage(t, today);
    assert.equal(r.entries.length, 1, t);
    const e = r.entries[0];
    return [e.amount, e.category, e.note];
  };
  it('An\'s two Oral-B messages: Mua sắm, model number is not an amount, no trailing "giá"', () => {
    assert.deepEqual(one('3 cái bàn chải điện Oral B Genius 9000 giá 3tr9'),
      [3900000, 'mua_sam', '3 cái bàn chải điện Oral B Genius 9000']);
    assert.deepEqual(one('8 đầu bàn chải điện Oral B deep clean giá 492k'),
      [492000, 'mua_sam', '8 đầu bàn chải điện Oral B deep clean']);
  });
  it('the amount after "giá" wins wherever it stands', () => {
    assert.deepEqual(one('giá 3tr9 bàn chải Genius 9000'), [3900000, 'mua_sam', 'bàn chải Genius 9000']);
    assert.deepEqual(one('laptop dell 5420 với giá 15tr'), [15000000, 'mua_sam', 'laptop dell 5420']);
  });
  it('two amounts without one "giá" are still rejected', () => {
    for (const t of ['cơm 40k 50k', 'iphone 15 giá 20tr giá 18tr']) {
      assert.throws(() => P.parseMessage(t, today), (e) => e.code === 'multi_amount', t);
    }
  });
  it('a utility word is a bill only as a phrase or with a month', () => {
    for (const t of ['tiền điện 800k', 'điện t9 800k', 'điện tháng 9 800k', 'dien t9 800k', 'dien thang 9 800k',
      'nước t10 200k', 'tiền gas 300k', 'cước mạng 200k']) {
      assert.equal(one(t)[1], 'hoa_don', t);
    }
    for (const t of ['điện 300k', 'mạng 220k', 'gas 400k', 'mang về 50k', 'điện thoại t9 300k']) {
      assert.notEqual(one(t)[1], 'hoa_don', t);
    }
  });
  it('appliances with "điện" are shopping', () => {
    for (const t of ['bàn chải điện 500k', 'quạt điện 400k', 'nồi cơm điện 1tr2', 'xe đạp điện 8tr']) {
      assert.equal(one(t)[1], 'mua_sam', t);
    }
  });
});

describe('words that collide once accents are stripped', () => {
  const cat = (t) => P.parseEntry(t).category;
  const cases = {
    'sửa tủ lạnh 500k': 'khac', 'vỏ xe 400k': 'di_chuyen', 'tàu hũ 20k': 'an_uong', 'cho em gái 500k': 'khac',
    'cá cảnh 300k': 'giai_tri', 'sơn nhà 3tr': 'khac', 'sửa chữa 500k': 'khac', 'bàn phím 2tr': 'mua_sam',
    'bánh xe 300k': 'di_chuyen', 'rượu vang 500k': 'giai_tri', 'tiền lốp 400k': 'khac',
    'sữa chua 30k': 'an_uong', 'sữa bột 700k': 'gia_dinh', 'vở 20k': 'giao_duc', 'đi chợ 200k': 'an_uong',
    'son môi 300k': 'mua_sam', 'phở 45k': 'an_uong', 'Phở 45K': 'an_uong', 'mỳ quảng 40k': 'an_uong',
    'cafe 30k': 'do_uong', 'grab 45k': 'di_chuyen', 'kfc 120k': 'an_uong'
  };
  for (const [t, c] of Object.entries(cases)) {
    it(JSON.stringify(t) + ' -> ' + c, () => assert.equal(cat(t), c));
  }
  it('Vietnamese one-word keywords are all accented; plain ones are brands or loanwords', () => {
    const plainVi = ['an', 'com', 'pho', 'cho', 'ca', 'sua', 'vo', 'son', 'tau', 'tang', 'quy', 'mua', 'phim'];
    const plain = new Set([].concat(...Object.values(P.KEYWORDS)));
    for (const k of plainVi) assert.ok(!plain.has(k), k);
  });
});
