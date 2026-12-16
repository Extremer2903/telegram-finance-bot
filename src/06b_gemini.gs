/**
 * Gemini (free tier) helpers: read one unparsed text message or one receipt photo into a
 * draft entry that the user confirms with inline buttons before anything is written.
 *
 * Privacy: only the single message text (or the photo) plus the category list is sent,
 * never the ledger. The API key comes from Script Property GEMINI_API_KEY, travels only in
 * the x-goog-api-key header, and is never logged or returned in error codes.
 *
 * REST: POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
 * (https://ai.google.dev/api/generate-content), structured output via
 * generationConfig.responseMimeType + responseJsonSchema.
 */
var Finbot = Finbot || {};

Finbot.Gemini = (function () {
  // Free-tier, stable, multimodal, fastest 3.5 model (ai.google.dev/gemini-api/docs/models,
  // docs/pricing: "Free of charge"). Override with Script Property GEMINI_MODEL.
  var DEFAULT_MODEL = 'gemini-3.5-flash-lite';
  var ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
  var MAX_IMAGE_BYTES = 10 * 1024 * 1024; // inline request limit is 20MB after base64
  var IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
  var DRAFT_TTL = 3600;
  var DRAFT_PREFIX = 'draft:';

  function prop(name) {
    if (typeof PropertiesService === 'undefined') return '';
    try {
      var v = PropertiesService.getScriptProperties().getProperty(name);
      return v ? String(v).trim() : '';
    } catch (e) { return ''; }
  }

  function incomeCats() { return Object.keys(Finbot.Parsing.INCOME_KEYWORDS); }

  function allCats() { return Object.keys(Finbot.Parsing.CATEGORIES); }

  function schema() {
    return {
      type: 'object',
      properties: {
        amount: { type: 'integer', description: 'Tổng số tiền VND (số nguyên). 0 nếu không thấy số tiền.' },
        type: { type: 'string', enum: ['chi', 'thu'] },
        category: { type: 'string', enum: allCats() },
        note: { type: 'string', description: 'Nội dung ngắn gọn bằng tiếng Việt, tối đa 80 ký tự.' },
        date: { type: ['string', 'null'], description: 'YYYY-MM-DD hoặc null nếu không rõ.' },
        merchant: { type: ['string', 'null'], description: 'Tên cửa hàng hoặc null.' }
      },
      required: ['amount', 'type', 'category', 'note', 'date', 'merchant'],
      additionalProperties: false
    };
  }

  function categoryList() {
    return allCats().map(function (k) {
      return k + ' = ' + Finbot.Parsing.CATEGORIES[k][0] + (incomeCats().indexOf(k) >= 0 ? ' (thu)' : ' (chi)');
    }).join('; ');
  }

  function instruction(today, photo) {
    return [
      'Bạn trích xuất MỘT khoản thu/chi của một gia đình Việt Nam. Hôm nay là ' + today + ' (Asia/Ho_Chi_Minh).',
      photo ? 'Đầu vào là ảnh hoá đơn hoặc ảnh chụp chuyển khoản ngân hàng: amount là số tiền cuối cùng (Tổng cộng/Thanh toán/Số tiền giao dịch); ' +
              'date là ngày trên ảnh; merchant là tên cửa hàng hoặc ngân hàng/người giao dịch; ' +
              'type = thu nếu là ảnh nhận tiền / biến động số dư dấu + / lương / hoàn tiền, ngược lại type = chi.'
            : 'Đầu vào là một tin nhắn: k/nghìn/ngàn = 1.000; tr/triệu/củ = 1.000.000; "2tr5" = 2.500.000; ' +
              '"hôm qua"/"hôm kia" thì tính date từ hôm nay; merchant null nếu không có.',
      'type = thu nếu là tiền nhận vào (lương, thưởng, được cho...), ngược lại chi.',
      'Danh mục hợp lệ: ' + categoryList() + '.',
      'Đi chợ, siêu thị, thực phẩm mua về nấu thuộc an_uong.',
      'Đồ điện, đồ gia dụng mua về (bàn chải điện, quạt điện, nồi cơm điện...) thuộc mua_sam; ' +
      'hoa_don chỉ dành cho tiền điện, nước, mạng, gas, tiền nhà và phí định kỳ.',
      'note không chứa số tiền và không kết thúc bằng chữ "giá".',
      'Không bịa số: nếu không chắc có số tiền thì amount = 0.'
    ].join('\n');
  }

  function failure(code, ms) { return { ok: false, error: code, ms: ms || 0 }; }

  /** One generateContent call with optional fallback model on 404/503. Returns {ok, data, ms} or {ok:false, error, ms}. Never throws. */
  function callModel(model, key, parts, today, photo) {
    var config = { responseMimeType: 'application/json', responseJsonSchema: schema(), maxOutputTokens: 512 };
    // MINIMAL is the default and lowest-latency level on 3.5 Flash-Lite; other models may reject it.
    if (model === DEFAULT_MODEL) config.thinkingConfig = { thinkingLevel: 'MINIMAL' };
    var body = {
      systemInstruction: { parts: [{ text: instruction(today, photo) }] },
      contents: [{ role: 'user', parts: parts }],
      generationConfig: config
    };
    var t0 = Date.now();
    var res;
    try {
      res = UrlFetchApp.fetch(ENDPOINT + encodeURIComponent(model) + ':generateContent', {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-goog-api-key': key },
        payload: JSON.stringify(body),
        muteHttpExceptions: true
      });
    } catch (e) {
      return failure('fetch', Date.now() - t0);
    }
    var ms = Date.now() - t0;
    var code = res.getResponseCode();
    if (code === 429) return failure('quota', ms);
    if (code !== 200) return failure('http_' + code, ms);
    var parsed;
    try { parsed = JSON.parse(res.getContentText()); } catch (e2) { return failure('bad_json', ms); }
    var cand = parsed && parsed.candidates && parsed.candidates[0];
    if (!cand || !cand.content || !cand.content.parts) {
      return failure(parsed && parsed.promptFeedback && parsed.promptFeedback.blockReason ? 'blocked' : 'empty', ms);
    }
    var text = cand.content.parts.filter(function (p) { return p && !p.thought && typeof p.text === 'string'; })
      .map(function (p) { return p.text; }).join('');
    var data;
    try { data = JSON.parse(text); } catch (e3) { return failure('bad_json', ms); }
    if (!data || typeof data !== 'object') return failure('bad_json', ms);
    return { ok: true, data: data, ms: ms };
  }

  function generate(parts, today, photo) {
    var key = prop('GEMINI_API_KEY');
    if (!key) return failure('no_key');
    if (typeof UrlFetchApp === 'undefined') return failure('no_fetch');
    var model = prop('GEMINI_MODEL') || DEFAULT_MODEL;
    var r = callModel(model, key, parts, today, photo);
    if (!r.ok && (r.error === 'http_404' || r.error === 'http_503')) {
      var fb = prop('GEMINI_FALLBACK_MODEL');
      if (fb && fb !== model) {
        var r2 = callModel(fb, key, parts, today, photo);
        r2.ms = (r.ms || 0) + (r2.ms || 0);
        return r2;
      }
    }
    return r;
  }

  function validDay(s, today) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    var d = Finbot.parseIsoDate(s);
    if (d.m < 1 || d.m > 12 || d.d < 1 || d.d > Finbot.monthRange(d.y, d.m)) return null;
    var oldest = today.add({ days: -366 }).isoDate();
    if (s > today.isoDate() || s < oldest) return null;
    return s;
  }

  /**
   * Turn model output into a draft {kind, amount, category, note, day, merchant}, or null when
   * it has no usable amount. Categories outside the list (or of the wrong kind) are re-derived
   * with the local keyword categorizer.
   */
  function toDraft(data, today) {
    var amount = Math.round(Number(data.amount));
    if (!isFinite(amount) || amount <= 0 || amount > Finbot.Parsing.MAX_AMOUNT) return null;
    var income = data.type === 'thu';
    var merchant = data.merchant ? String(data.merchant).trim().slice(0, 60) : '';
    var note = Finbot.Parsing.dropPriceWord(String(data.note || '').replace(/\s+/g, ' ').trim()).slice(0, 120);
    if (!note) note = merchant;
    var cat = String(data.category || '');
    var isIncomeCat = incomeCats().indexOf(cat) >= 0;
    if (!Finbot.Parsing.CATEGORIES[cat] || isIncomeCat !== income) {
      cat = Finbot.Parsing.categorize(note + ' ' + merchant, income);
    }
    if (!note) note = Finbot.Parsing.CATEGORIES[cat][0];
    return {
      kind: income ? 'income' : 'expense',
      amount: amount,
      category: cat,
      note: note,
      day: validDay(data.date, today),
      merchant: merchant
    };
  }

  function fromText(text, today) {
    var r = generate([{ text: String(text).slice(0, 500) }], today.isoDate(), false);
    if (!r.ok) return r;
    var d = toDraft(r.data, today);
    return d ? { ok: true, draft: d, ms: r.ms } : failure('no_amount', r.ms);
  }

  function fromImage(base64, mime, caption, today) {
    var parts = [{ inlineData: { mimeType: mime, data: base64 } }];
    if (caption) parts.push({ text: 'Ghi chú của người gửi: ' + String(caption).slice(0, 200) });
    var r = generate(parts, today.isoDate(), true);
    if (!r.ok) return r;
    var d = toDraft(r.data, today);
    return d ? { ok: true, draft: d, ms: r.ms } : failure('no_amount', r.ms);
  }

  /** Pick the image to read from a Telegram message: largest photo size or an image document. */
  function imageOf(msg) {
    if (!msg) return null;
    if (msg.photo && msg.photo.length) {
      var sizes = msg.photo.filter(function (p) { return !p.file_size || p.file_size <= MAX_IMAGE_BYTES; });
      if (!sizes.length) return { tooBig: true };
      sizes.sort(function (a, b) { return (a.width * a.height) - (b.width * b.height); });
      return { fileId: sizes[sizes.length - 1].file_id, mime: 'image/jpeg' };
    }
    var doc = msg.document;
    if (doc && IMAGE_MIMES.indexOf(String(doc.mime_type || '').toLowerCase()) >= 0) {
      if (doc.file_size && doc.file_size > MAX_IMAGE_BYTES) return { tooBig: true };
      return { fileId: doc.file_id, mime: String(doc.mime_type).toLowerCase() };
    }
    return null;
  }

  /* ---------- drafts (CacheService, 1 hour) ---------- */

  function draftKey(chatId, id) { return DRAFT_PREFIX + chatId + ':' + id; }

  function saveDraft(chatId, id, draft) {
    if (typeof CacheService === 'undefined') return false;
    try {
      CacheService.getScriptCache().put(draftKey(chatId, id), JSON.stringify(draft), DRAFT_TTL);
      return true;
    } catch (e) { return false; }
  }

  function loadDraft(chatId, id) {
    var raw = Finbot.cacheGet(draftKey(chatId, id));
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function dropDraft(chatId, id) { Finbot.cacheRemove(draftKey(chatId, id)); }

  return {
    fromText: fromText,
    fromImage: fromImage,
    imageOf: imageOf,
    saveDraft: saveDraft,
    loadDraft: loadDraft,
    dropDraft: dropDraft
  };
})();
