'use strict';

const { loadFinbot } = require('./load');

const OWNER = 1001;
const WIFE = 1002;
const STRANGER = 9999;

function makeClock(ctx, y, m, d, h, min, s) {
  const F = ctx.Finbot;
  let cur = new F.TzDate(y || 2026, m || 11, d || 15, h || 12, min || 0, s || 0);
  const clock = function () { return cur.clone(); };
  clock.set = function (yy, mm, dd, hh, mi, ss) {
    cur = new F.TzDate(yy, mm, dd, hh || 0, mi || 0, ss || 0);
  };
  clock.add = function (spec) { cur = cur.add(spec); };
  clock.value = function () { return cur; };
  return clock;
}

function make(opts) {
  opts = opts || {};
  const loaded = loadFinbot(opts);
  const { ctx, mocks } = loaded;
  const clock = makeClock(ctx, 2026, 11, 15, 12, 0, 0);
  ctx.Finbot._clock = clock;
  const store = new ctx.Finbot.Store(mocks.ss);
  const app = new ctx.Finbot.FinanceApp(store, clock);
  if (opts.owner !== false) {
    app.handle(OWNER, OWNER, 'Anh Extremer', '/start');
  }
  return { app, clock, store, ctx, mocks, ss: mocks.ss };
}

function say(app, text, uid, name) {
  uid = uid === undefined ? OWNER : uid;
  name = name === undefined ? 'Anh Extremer' : name;
  const r = app.handle(uid, uid, name, text);
  return r.join('\n');
}

function addWife(app) {
  const out = say(app, '/themthanhvien');
  const m = out.match(/<code>([A-Z0-9]{8})<\/code>/);
  if (!m) throw new Error('no invite code in: ' + out);
  return { code: m[1], join: say(app, '/join ' + m[1], WIFE, 'Vợ') };
}

function visibleRows(store, tab) {
  return store.listVisible(tab);
}

function telegramUpdate(updateId, text, user) {
  user = user || { id: OWNER, first_name: 'Anh', last_name: 'Extremer' };
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      text: text,
      chat: { id: user.id, type: 'private' },
      from: user
    }
  };
}

function postEvent(secret, update, query) {
  const q = Object.assign({ k: secret }, query || {});
  return {
    parameter: q,
    postData: { contents: JSON.stringify(update), type: 'application/json' }
  };
}

module.exports = {
  OWNER, WIFE, STRANGER,
  make, say, addWife, makeClock, visibleRows, telegramUpdate, postEvent
};
