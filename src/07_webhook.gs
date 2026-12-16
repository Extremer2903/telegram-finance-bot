/**
 * Telegram webhook entry (doPost / doGet), reminder trigger, and setup helpers.
 *
 * Auth: Apps Script doPost cannot read HTTP headers, so the webhook URL must
 * carry WEBHOOK_SECRET as query param `k` (or pathInfo). Telegram's
 * secret_token header is therefore not used.
 *
 * Dedup: update_id is recorded in CacheService + hidden tab `_seen` under LockService
 * after the update is handled. Anything other than the body `ok` makes finbot-proxy
 * answer 502, so Telegram resends: `no_token`, `unauthorized`, and `retry` (Sheet or
 * script error before the update was handled, at most MAX_ATTEMPTS times).
 *
 * This file never logs property values or tokens.
 */
var Finbot = Finbot || {};

Finbot.Webhook = (function () {
  var CACHE_TTL = 21600; // 6 hours
  var LOCK_MS = 20000;
  // callback_query carries the Lưu / Sửa / Huỷ button taps on Gemini drafts.
  var ALLOWED_UPDATES = ['message', 'callback_query'];

  var _propMemo = null;

  function props() {
    if (typeof PropertiesService === 'undefined') {
      return { getProperty: function () { return null; }, setProperty: function () {} };
    }
    return {
      getProperty: function (name) {
        if (!_propMemo) {
          try { _propMemo = PropertiesService.getScriptProperties().getProperties() || {}; }
          catch (e) { _propMemo = {}; }
        }
        return Object.prototype.hasOwnProperty.call(_propMemo, name) ? _propMemo[name] : null;
      },
      setProperty: function (k, v) {
        PropertiesService.getScriptProperties().setProperty(k, v);
        if (!_propMemo) _propMemo = {};
        _propMemo[k] = String(v);
      }
    };
  }

  function getProp(name) {
    var v = props().getProperty(name);
    return v ? String(v).trim() : '';
  }

  function jsonOut(obj, mime) {
    var text = typeof obj === 'string' ? obj : JSON.stringify(obj);
    if (typeof ContentService === 'undefined') return { content: text, mime: mime || 'text/plain' };
    var out = ContentService.createTextOutput(text);
    if (mime === 'json' && ContentService.MimeType) out.setMimeType(ContentService.MimeType.JSON);
    return out;
  }

  /**
   * ContentService replies 302-redirect to script.googleusercontent.com; Telegram
   * treats that as a webhook error and retries. HtmlService returns 200 in place
   * (Google Content Service redirects docs; TheMaster on SO 69769477; confirmed
   * again in pretix #5413, 2025). Dedup is still kept for timeouts/retries.
   */
  function htmlOut(text) {
    text = text == null ? 'ok' : String(text);
    if (typeof HtmlService !== 'undefined' && HtmlService.createHtmlOutput) {
      return HtmlService.createHtmlOutput(text);
    }
    return jsonOut(text);
  }

  function webhookSecretFrom(e) {
    if (!e) return '';
    if (e.parameter && (e.parameter.k || e.parameter.secret)) return String(e.parameter.k || e.parameter.secret);
    if (e.pathInfo) {
      var p = String(e.pathInfo).replace(/^\/+|\/+$/g, '');
      if (p) return p.split('/')[0];
    }
    return '';
  }

  function allowedList() {
    var raw = getProp('ALLOWED') || getProp('ALLOWED_USERS');
    if (!raw) return null;
    return raw.split(/[,\s]+/).filter(Boolean).map(String);
  }

  function isAllowed(userId) {
    var list = allowedList();
    if (!list || !list.length) return true;
    return list.indexOf(String(userId)) >= 0;
  }

  function cacheGet(key) {
    if (typeof CacheService === 'undefined') return null;
    try { return CacheService.getScriptCache().get(key); } catch (e) { return null; }
  }

  function cachePut(key, val) {
    if (typeof CacheService === 'undefined') return;
    try { CacheService.getScriptCache().put(key, val, CACHE_TTL); } catch (e) {}
  }

  function alreadySeen(store, updateId) {
    var key = 'upd:' + updateId;
    if (cacheGet(key)) return true;
    if (store.hasSeen(updateId)) {
      cachePut(key, '1');
      return true;
    }
    return false;
  }

  function markSeen(store, updateId) {
    cachePut('upd:' + updateId, '1');
    store.markSeen(updateId);
  }

  function telegramCall(token, method, payload) {
    if (typeof UrlFetchApp === 'undefined') {
      if (Finbot._telegramCalls) Finbot._telegramCalls.push({ method: method, payload: payload });
      return { ok: true, result: {} };
    }
    var url = 'https://api.telegram.org/bot' + token + '/' + method;
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload || {}),
      muteHttpExceptions: true,
      followRedirects: true
    });
    var body = res.getContentText();
    var parsed;
    try { parsed = JSON.parse(body); } catch (e) { parsed = { ok: false, description: 'non-json' }; }
    return parsed;
  }

  function chunks(text, n) {
    n = n || 4000;
    var out = [];
    text = String(text || '');
    while (text.length > n) {
      var cut = text.lastIndexOf('\n', n);
      if (cut <= 0) cut = n;
      out.push(text.slice(0, cut));
      text = text.slice(cut).replace(/^\n+/, '');
    }
    out.push(text);
    return out;
  }

  /** `markup` (optional inline keyboard) is attached to the last chunk only. */
  /** Sends text in chunks; returns false when a chunk failed both as HTML and as plain text. */
  function send(token, chatId, text, markup) {
    var delivered = true;
    var parts = chunks(text);
    for (var i = 0; i < parts.length; i++) {
      var payload = { chat_id: chatId, text: parts[i], parse_mode: 'HTML', disable_web_page_preview: true };
      if (markup && i === parts.length - 1) payload.reply_markup = markup;
      var r = telegramCall(token, 'sendMessage', payload);
      if (!r || !r.ok) {
        // Resend as plain text only when Telegram could not parse the HTML (or gave no clear answer);
        // "chat not found" or "bot was blocked" would fail the same way again.
        var desc = String((r && r.description) || '');
        if (r && (r.error_code === 400 || r.error_code === 403) && !/entit/i.test(desc)) {
          delivered = false;
          continue;
        }
        var plain = String(parts[i]).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>').replace(/&quot;/g, '"');
        var retry = { chat_id: chatId, text: plain };
        if (payload.reply_markup) retry.reply_markup = payload.reply_markup;
        var r2 = telegramCall(token, 'sendMessage', retry);
        if (!r2 || !r2.ok) delivered = false;
      }
    }
    return delivered;
  }

  /** Send the household notices (and budget milestone alerts) built while handling this update. */
  function notifyOthers(app, store, token, updateId) {
    var list;
    try { list = app.buildNotices(); } catch (be) { return; }
    var authorId = (app.notices && app.notices.length)
      ? app.notices[0].m.user_id
      : ((app.budgetAlerts && app.budgetAlerts.length) ? app.budgetAlerts[0].m.user_id : '');
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      var r;
      try {
        r = telegramCall(token, 'sendMessage', { chat_id: n.chat_id, text: n.text, parse_mode: 'HTML', disable_web_page_preview: true });
      } catch (se) {
        r = { ok: false, description: String(se).slice(0, 80) };
      }
      r = r || { ok: false, description: 'no response' };
      store.recordNotify({
        ts: Finbot.nowLocal().ts(),
        update_id: String(updateId),
        author_id: authorId,
        recipient_id: n.user_id,
        ok: r.ok ? 1 : 0,
        error_code: r.ok ? '' : (r.error_code || ''),
        error: r.ok ? '' : String(r.description || '').slice(0, 80)
      });
    }
  }

  function draftKeyboard(id) {
    return {
      inline_keyboard: [
        [
          { text: '✅ Lưu', callback_data: 'd:s:' + id },
          { text: '✏️ Sửa', callback_data: 'd:e:' + id },
          { text: '❌ Huỷ', callback_data: 'd:c:' + id }
        ],
        [
          { text: '🔄 Đổi danh mục / Thu-Chi', callback_data: 'd:m:' + id }
        ]
      ]
    };
  }

  /** Download a Telegram file as base64. The URL carries the bot token, so it is never logged. */
  function telegramFileBase64(token, fileId) {
    var info = telegramCall(token, 'getFile', { file_id: fileId });
    var path = info && info.ok && info.result && info.result.file_path;
    if (!path || typeof UrlFetchApp === 'undefined') return null;
    try {
      var res = UrlFetchApp.fetch('https://api.telegram.org/file/bot' + token + '/' + path, { muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) return null;
      return Utilities.base64Encode(res.getContent());
    } catch (e) {
      return null;
    }
  }

  /**
   * Gemini step, run after the script lock is released so a slow model call never blocks other
   * updates. Sends either a draft with Lưu / Sửa / Huỷ buttons or a polite manual-entry reply.
   * Returns a short _perf detail (error codes only, no secrets).
   */
  function runAi(app, token, chatId, draftId, req) {
    var today = Finbot.nowLocal().date();
    var photo = !!req.image;
    var r;
    if (photo) {
      telegramCall(token, 'sendChatAction', { chat_id: chatId, action: 'typing' });
      var b64 = telegramFileBase64(token, req.image.fileId);
      r = b64 ? Finbot.Gemini.fromImage(b64, req.image.mime, req.caption, today) : { ok: false, error: 'tg_file', ms: 0 };
    } else {
      r = Finbot.Gemini.fromText(req.text, today);
    }
    var detail = 'ai=' + (photo ? 'photo' : 'text') + ' gemini=' + (r.ms || 0) + 'ms ';
    var reply;
    var markup = null;
    if (r.ok) {
      r.draft.user_id = req.userId;
      r.draft.photo = photo;
      if (!r.draft.day) r.draft.day = today.isoDate(); // keep the date shown in the draft even if Lưu is tapped tomorrow
      if (Finbot.Gemini.saveDraft(chatId, draftId, r.draft)) {
        reply = app.draftText(r.draft, photo);
        markup = draftKeyboard(draftId);
      } else {
        r = { ok: false, error: 'cache' };
      }
    }
    if (!r.ok) {
      if (!photo && (r.error === 'no_amount' || r.error === 'no_key')) reply = Finbot.NO_AMOUNT_TEXT;
      else if (photo && r.error === 'no_amount') reply = '🤔 {{E}} không thấy tổng tiền trên ảnh này {{u}}. {{U}} gõ tay giúp {{e}} nhé, ví dụ: <code>siêu thị 350k</code>.';
      else reply = Finbot.AI_FAIL_TEXT.replace('{what}', photo ? 'ảnh hoá đơn' : 'tin này');
    }
    send(token, chatId, Finbot.personalize(reply, req.userId), markup);
    return detail + (r.ok ? 'ok' : 'err:' + r.error);
  }

  function acquireLock() {
    if (typeof LockService === 'undefined') return { releaseLock: function () {} };
    var lock = LockService.getScriptLock();
    lock.waitLock(LOCK_MS);
    return lock;
  }

  function processMessage(app, msg) {
    if (!msg || !msg.from || msg.from.is_bot) return [];
    var text = msg.text;
    var chat = msg.chat || {};
    var frm = msg.from;
    var name = [frm.first_name, frm.last_name].filter(Boolean).join(' ') || frm.username || '';
    if (text === undefined || text === null) {
      if (chat.type === 'private' && app.member(frm.id)) {
        var image = Finbot.Gemini.imageOf(msg);
        if (image && image.tooBig) {
          return Finbot.personalizeAll(['📦 Ảnh này lớn quá {{u}} ơi. {{U}} gửi ảnh nhỏ hơn 10MB hoặc gõ tay giúp {{e}} nhé.'], frm.id);
        }
        if (image && app.aiFallback) {
          app.aiRequest = { image: image, caption: msg.caption || '', userId: frm.id };
          return [];
        }
        return Finbot.personalizeAll(['✍️ {{E}} chỉ đọc được tin nhắn chữ hoặc ảnh hoá đơn thôi {{u}}, ví dụ: <code>ăn trưa 50k</code>'], frm.id);
      }
      return [];
    }
    if (chat.type !== 'private' && String(text).charAt(0) !== '/') return [];
    // Optional allow-list. /join still goes through so an invited person can enter
    // if An put them on ALLOWED later; if ALLOWED is set, reject others.
    if (allowedList() && !isAllowed(frm.id) && String(text).split(/\s+/)[0].replace(/@.*$/, '').toLowerCase() !== '/join') {
      return Finbot.personalizeAll([Finbot.REJECT_TEXT], frm.id);
    }
    return app.handle(frm.id, chat.id, name, text, chat.type || 'private');
  }

  /** Inline-button tap. Runs inside the lock (Lưu / Hoàn tác / Đổi danh mục write the ledger); Telegram calls happen later. */
  function processCallback(app, cq) {
    var msg = cq.message || {};
    var chat = msg.chat || {};
    if (!cq.from || chat.type !== 'private') return null;
    if (allowedList() && !isAllowed(cq.from.id)) return { toast: '🔒', text: Finbot.REJECT_TEXT };
    return app.handleCallback(cq.from.id, chat.id, cq.data);
  }

  function finishCallback(token, cq, result) {
    var uid = cq.from && cq.from.id;
    var answer = { callback_query_id: cq.id };
    if (result && result.toast) answer.text = Finbot.personalize(result.toast, uid);
    telegramCall(token, 'answerCallbackQuery', answer);
    if (!result || !cq.message) return;
    var chatId = cq.message.chat.id;
    var msgId = cq.message.message_id;
    if (result.editText) {
      var editPayload = {
        chat_id: chatId,
        message_id: msgId,
        text: Finbot.personalize(result.editText, uid),
        parse_mode: 'HTML',
        disable_web_page_preview: true
      };
      if (result.markup) editPayload.reply_markup = result.markup;
      telegramCall(token, 'editMessageText', editPayload);
      return;
    }
    if (result.editMarkup) {
      telegramCall(token, 'editMessageReplyMarkup', {
        chat_id: chatId, message_id: msgId, reply_markup: result.editMarkup
      });
      if (result.text) send(token, chatId, Finbot.personalize(result.text, uid), result.markup || null);
      return;
    }
    telegramCall(token, 'editMessageReplyMarkup', {
      chat_id: chatId, message_id: msgId, reply_markup: { inline_keyboard: [] }
    });
    if (result.text) send(token, chatId, Finbot.personalize(result.text, uid), result.markup || null);
  }

  var MAX_ATTEMPTS = 3;
  var GAVE_UP_TEXT = '😥 Xin lỗi {{u}}, {{e}} chưa xử lý được tin này. {{U}} gửi lại giúp {{e}} sau ít phút nhé.';

  function updateChatId(update) {
    if (update.message && update.message.chat) return update.message.chat.id;
    var cq = update.callback_query;
    if (cq && cq.message && cq.message.chat) return cq.message.chat.id;
    return null;
  }

  function updateUserId(update) {
    var from = (update.message && update.message.from) || (update.callback_query && update.callback_query.from);
    return from ? from.id : null;
  }

  /**
   * The update could not be handled (Sheet, cache or script error before processing).
   * First attempts answer `retry` so the proxy sends it again; after MAX_ATTEMPTS the user
   * is told and the update is acked (`ok`) so it cannot block the queue. Returns the status.
   */
  function failedUpdate(token, update, chatId) {
    var key = 'fail:' + update.update_id;
    var attempts = (parseInt(cacheGet(key), 10) || 0) + 1;
    cachePut(key, String(attempts));
    if (attempts < MAX_ATTEMPTS) return 'retry';
    cachePut('upd:' + update.update_id, '1');
    if (chatId != null) {
      try {
        send(token, chatId, Finbot.personalize(GAVE_UP_TEXT, updateUserId(update)));
      } catch (sendErr) {
        if (typeof Logger !== 'undefined') Logger.log('doPost give-up send error: ' + sendErr);
      }
    }
    return 'ok';
  }

  // A batch (body {"batch": [update, ...]}, sent by the test proxy for one chat) holds the script
  // lock while it handles its updates in order, but starts no new update after BATCH_LOCK_MS,
  // so another caller waiting on the lock (LOCK_MS) still gets it in time.
  var BATCH_MAX = 5;
  var BATCH_LOCK_MS = 12000;

  function nowMs() { return Date.now ? Date.now() : 0; }

  /**
   * Handles updates in order under one script lock, then makes their Telegram calls in the same
   * order after the lock is released. Returns one entry per update whose status is `ok`,
   * `retry`, or `skip` (not started; the caller sends it again). It stops at the first update
   * that could not be handled, so a later update never overtakes it.
   * A lock timeout throws, as before: Google answers an error page and the caller retries.
   */
  function runUpdates(updates, token) {
    var t0 = nowMs();
    var res = updates.map(function (u) { return { status: 'skip', update: u }; });
    var todo = [];
    for (var i = 0; i < updates.length; i++) {
      var u = updates[i];
      if (!u || u.update_id == null || cacheGet('upd:' + u.update_id)) res[i].status = 'ok';
      else todo.push(res[i]);
    }
    if (!todo.length) return res;
    var lock = acquireLock();
    var store = null;
    var failed = null;
    try {
      for (var j = 0; j < todo.length; j++) {
        if (j > 0 && nowMs() - t0 > BATCH_LOCK_MS) break;
        var r = todo[j];
        var update = r.update;
        var handled = false;
        var app = null;
        r.started = nowMs();
        r.marks = {};
        r.chatId = updateChatId(update);
        try {
          if (cacheGet('upd:' + update.update_id)) { r.status = 'ok'; continue; }
          if (!store) store = Finbot.Store.open();
          r.marks.open = nowMs() - r.started;
          if (alreadySeen(store, update.update_id)) { r.status = 'ok'; continue; }
          r.marks.seen = nowMs() - r.started;
          app = new Finbot.FinanceApp(store, Finbot.nowLocal);
          app.aiFallback = true;
          r.marks.brands = nowMs() - r.started;
          if (update.message) {
            r.replies = processMessage(app, update.message);
          } else if (update.callback_query) {
            r.cbResult = processCallback(app, update.callback_query);
          }
          handled = true;
          r.marks.handle = nowMs() - r.started;
          // Recorded only after the update was handled, so a failure above leaves it retryable.
          markSeen(store, update.update_id);
        } catch (err) {
          if (typeof Logger !== 'undefined') Logger.log('doPost error: ' + err);
          if (typeof console !== 'undefined') console.error(err);
          if (!handled) { failed = r; break; }
          r.detail = 'seen_error';
        }
        r.status = 'ok';
        r.app = app;
        r.store = store;
      }
    } finally {
      try { if (lock) lock.releaseLock(); } catch (x) {}
    }
    if (failed) failed.status = failedUpdate(token, failed.update, failed.chatId);
    for (var k = 0; k < todo.length; k++) {
      if (todo[k].app) deliver(token, todo[k], updates.length > 1 ? 'batch' + updates.length : '');
    }
    return res;
  }

  /** Telegram calls for one handled update (replies, button answer, household notices, AI draft), then its _perf row. */
  function deliver(token, r, tag) {
    var update = r.update;
    var app = r.app;
    var detail = r.detail || '';
    try {
      if (r.replies && r.replies.length && r.chatId != null) {
        for (var i = 0; i < r.replies.length; i++) {
          var mk = (i === r.replies.length - 1 && app.replyMarkup) ? app.replyMarkup : null;
          if (!send(token, r.chatId, r.replies[i], mk)) detail = 'send_failed';
        }
      }
      if (update.callback_query) {
        finishCallback(token, update.callback_query, r.cbResult);
        if (r.cbResult) detail = 'cb';
      }
      if ((app.notices && app.notices.length) || (app.budgetAlerts && app.budgetAlerts.length)) {
        notifyOthers(app, r.store, token, update.update_id);
      }
      if (app.aiRequest && r.chatId != null) {
        detail = runAi(app, token, r.chatId, String(update.update_id), app.aiRequest);
      }
    } catch (sendErr) {
      if (typeof Logger !== 'undefined') Logger.log('doPost send error: ' + sendErr);
      detail = (detail ? detail + ' ' : '') + 'send_error';
    }
    r.marks.send = nowMs() - r.started;
    if (tag) detail = detail ? detail + ' ' + tag : tag;
    if (r.store && r.store.recordPerf && r.started) {
      try {
        r.store.recordPerf({
          ts: Finbot.nowLocal().ts(),
          update_id: String(update.update_id),
          total_ms: nowMs() - r.started,
          open_ms: r.marks.open != null ? r.marks.open : '',
          seen_ms: r.marks.seen != null ? r.marks.seen : '',
          brands_ms: r.marks.brands != null ? r.marks.brands : '',
          handle_ms: r.marks.handle != null ? r.marks.handle : '',
          send_ms: r.marks.send,
          detail: detail
        });
      } catch (pe) {}
    }
  }

  /**
   * One update (Telegram, finbot-proxy): answers `ok`, `retry`, `no_token` or `unauthorized`.
   * A batch {"batch": [...]} (test proxy) answers `batch:` plus one status per update, comma-separated.
   */
  function doPost(e) {
    var secret = getProp('WEBHOOK_SECRET');
    var got = webhookSecretFrom(e);
    if (!secret || got !== secret) return htmlOut('unauthorized');

    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '';
    var body;
    try { body = JSON.parse(raw); } catch (ex) { return htmlOut('ok'); }
    // No token: answer non-ok so the proxy keeps the update.
    var token;
    if (body && Array.isArray(body.batch)) {
      var list = body.batch.slice(0, BATCH_MAX);
      token = getProp('TELEGRAM_TOKEN') || getProp('TELEGRAM_BOT_TOKEN');
      if (!token) return htmlOut('batch:' + list.map(function () { return 'no_token'; }).join(','));
      return htmlOut('batch:' + runUpdates(list, token).map(function (r) { return r.status; }).join(','));
    }
    var update = body;
    if (!update || update.update_id == null) return htmlOut('ok');
    // Fast path: Telegram may retry after a 302/timeout. Do not open the sheet or wait on the lock.
    if (cacheGet('upd:' + update.update_id)) return htmlOut('ok');
    token = getProp('TELEGRAM_TOKEN') || getProp('TELEGRAM_BOT_TOKEN');
    if (!token) return htmlOut('no_token');
    return htmlOut(runUpdates([update], token)[0].status);
  }

  function doGet(e) {
    var secret = getProp('WEBHOOK_SECRET');
    var got = webhookSecretFrom(e);
    if (secret && got === secret) return jsonOut({ ok: true, service: 'finbot-gas' }, 'json');
    return jsonOut('finbot-gas');
  }

  function tickReminders() {
    var token = getProp('TELEGRAM_TOKEN') || getProp('TELEGRAM_BOT_TOKEN');
    if (!token) return;
    var lock;
    try { lock = acquireLock(); } catch (e) { return; }
    try {
      var store = Finbot.Store.open();
      var app = new Finbot.FinanceApp(store, Finbot.nowLocal);
      var due = app.dueReminders();
      for (var i = 0; i < due.length; i++) send(token, due[i][0], due[i][1]);
      var weekly = app.dueWeeklySummary();
      for (var w = 0; w < weekly.length; w++) send(token, weekly[w][0], weekly[w][1]);
      // Daily log maintenance (keep 30 days of _seen, _perf, _notify_log via single-write prune).
      var pruneMarker = 'd:' + Finbot.nowLocal().isoDate();
      if (store.getKv('last_prune_day', '') !== pruneMarker) {
        try {
          store.pruneLogs(30);
          store.setKv('last_prune_day', pruneMarker);
        } catch (e2) {}
      }
    } catch (err) {
      if (typeof Logger !== 'undefined') Logger.log('tickReminders error: ' + err);
    } finally {
      try { if (lock) lock.releaseLock(); } catch (x) {}
    }
  }

  function setupTriggers() {
    if (typeof ScriptApp === 'undefined') return;
    var triggers = ScriptApp.getProjectTriggers();
    for (var i = 0; i < triggers.length; i++) {
      var h = triggers[i].getHandlerFunction();
      if (h === 'tickReminders' || h === 'tickFinbotReminders') ScriptApp.deleteTrigger(triggers[i]);
    }
    ScriptApp.newTrigger('tickReminders').timeBased().everyMinutes(10).create();
  }

  function registerCommands(token) {
    var cmds = Finbot.COMMANDS.concat(Finbot.EXTRA_COMMANDS).map(function (c) {
      return { command: c[0], description: c[1] };
    });
    return telegramCall(token, 'setMyCommands', { commands: cmds });
  }

  /** Create a WEBHOOK_SECRET in Script Properties if missing. Never logs the value. */
  function ensureWebhookSecret() {
    var secret = getProp('WEBHOOK_SECRET');
    if (secret) return secret;
    var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    var out = '';
    var i;
    if (typeof Utilities !== 'undefined' && Utilities.getUuid) {
      out = String(Utilities.getUuid()).replace(/-/g, '') + String(Utilities.getUuid()).replace(/-/g, '');
      out = out.slice(0, 48);
    } else {
      for (i = 0; i < 40; i++) out += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    }
    props().setProperty('WEBHOOK_SECRET', out);
    return out;
  }

  /**
   * Run from the Apps Script editor AFTER deploying the web app.
   * webAppUrl must be the /exec URL of THIS project. The secret is appended
   * as ?k=... and is not written to the log.
   */
  function setTelegramWebhook(webAppUrl) {
    var token = getProp('TELEGRAM_TOKEN') || getProp('TELEGRAM_BOT_TOKEN');
    var secret = ensureWebhookSecret();
    if (!token) throw new Error('Missing TELEGRAM_TOKEN');
    if (!webAppUrl) throw new Error('Pass the web app /exec URL');
    var url = String(webAppUrl).trim();
    if (!/^https:\/\/script\.google\.com\//.test(url)) {
      throw new Error('URL must be the Apps Script /exec URL');
    }
    url = url.replace(/[?&]k=[^&]*/g, '');
    url = url.replace(/\?$/, '').replace(/&&+/g, '&');
    var join = url.indexOf('?') >= 0 ? '&' : '?';
    url = url + join + 'k=' + encodeURIComponent(secret);
    var res = telegramCall(token, 'setWebhook', {
      url: url,
      allowed_updates: ALLOWED_UPDATES,
      drop_pending_updates: false
    });
    if (typeof Logger !== 'undefined') {
      Logger.log('setWebhook finished, ok=' + !!(res && res.ok) + ' (URL with secret not logged)');
    }
    return res;
  }

  /**
   * Run once from the Apps Script editor after deploying the Gemini build: keeps the current
   * webhook URL (e.g. the Cloudflare Worker) and only adds callback_query to allowed_updates so
   * button taps reach the bot. The URL (it carries the secret) is never logged.
   */
  function enableReceiptButtons() {
    var token = getProp('TELEGRAM_TOKEN') || getProp('TELEGRAM_BOT_TOKEN');
    if (!token) throw new Error('Missing TELEGRAM_TOKEN');
    var info = telegramCall(token, 'getWebhookInfo', {});
    var url = info && info.ok && info.result && info.result.url;
    if (!url) throw new Error('No webhook is set; run goLive first');
    var res = telegramCall(token, 'setWebhook', { url: url, allowed_updates: ALLOWED_UPDATES, drop_pending_updates: false });
    var after = telegramCall(token, 'getWebhookInfo', {});
    var allowed = (after && after.result && after.result.allowed_updates) || [];
    if (typeof Logger !== 'undefined') {
      Logger.log('enableReceiptButtons ok=' + !!(res && res.ok) + ' allowed_updates=' + JSON.stringify(allowed));
    }
    return !!(res && res.ok);
  }

  function deleteTelegramWebhook() {
    var token = getProp('TELEGRAM_TOKEN') || getProp('TELEGRAM_BOT_TOKEN');
    if (!token) throw new Error('Missing TELEGRAM_TOKEN');
    return telegramCall(token, 'deleteWebhook', { drop_pending_updates: false });
  }

  function setupFinbot() {
    ensureWebhookSecret();
    setupTriggers();
    var token = getProp('TELEGRAM_TOKEN') || getProp('TELEGRAM_BOT_TOKEN');
    if (token) registerCommands(token);
    if (typeof Logger !== 'undefined') {
      Logger.log('setupFinbot done (triggers + commands). To cut over, run goLive(execUrl).');
    }
    return 'ok';
  }

  /**
   * One-shot cutover helper: ensure secret + triggers + commands, then set webhook.
   * Run from the Apps Script editor with the web app /exec URL. Not called automatically.
   */
  function goLive(webAppUrl) {
    if (!webAppUrl) throw new Error('Pass the web app /exec URL, e.g. goLive(\'https://script.google.com/macros/s/.../exec\')');
    setupFinbot();
    return setTelegramWebhook(webAppUrl);
  }

  return {
    doPost: doPost,
    doGet: doGet,
    tickReminders: tickReminders,
    setupTriggers: setupTriggers,
    setupFinbot: setupFinbot,
    goLive: goLive,
    setTelegramWebhook: setTelegramWebhook,
    deleteTelegramWebhook: deleteTelegramWebhook,
    enableReceiptButtons: enableReceiptButtons,
    registerCommands: registerCommands,
    ensureWebhookSecret: ensureWebhookSecret,
    webhookSecretFrom: webhookSecretFrom,
    alreadySeen: alreadySeen,
    markSeen: markSeen,
    processMessage: processMessage,
    processCallback: processCallback,
    send: send,
    telegramCall: telegramCall,
    isAllowed: isAllowed
  };
})();

function doPost(e) { return Finbot.Webhook.doPost(e); }
function doGet(e) { return Finbot.Webhook.doGet(e); }
function tickReminders() { return Finbot.Webhook.tickReminders(); }
function setupFinbot() { return Finbot.Webhook.setupFinbot(); }
function goLive(webAppUrl) { return Finbot.Webhook.goLive(webAppUrl); }
function setTelegramWebhook(webAppUrl) { return Finbot.Webhook.setTelegramWebhook(webAppUrl); }
function enableReceiptButtons() { return Finbot.Webhook.enableReceiptButtons(); }
function deleteTelegramWebhook() { return Finbot.Webhook.deleteTelegramWebhook(); }
