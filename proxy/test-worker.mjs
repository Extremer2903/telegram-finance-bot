// node --experimental-sqlite test-worker.mjs — unit test for worker.js with an in-memory D1 stand-in.
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import worker, { GasGate } from './worker.js';
import { createHash } from 'node:crypto';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE queue (update_id INTEGER PRIMARY KEY, body TEXT NOT NULL, q TEXT, tries INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'pending', last_reply TEXT, first_error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)");
  return {
    raw: db,
    prepare(sql) {
      const st = db.prepare(sql);
      let args = [];
      const api = {
        bind(...a) { args = a; return api; },
        async run() { st.run(...args); return { success: true }; },
        async all() { return { results: st.all(...args) }; },
      };
      return api;
    },
  };
}

let T = 1_800_000_000_000;
Date.now = () => T;
const advance = (ms) => { T += ms; };

let gasCalls = 0;
let gasReplies = [];
let inflight = 0;
let maxInflight = 0;
let order = [];
let sizes = [];
globalThis.fetch = async (url, o) => {
  if (o && o.method === 'POST') {
    gasCalls++;
    const b = JSON.parse(o.body);
    const n = b.batch ? b.batch.length : 0;
    sizes.push(n || 1);
    for (const u of b.batch || [b]) order.push(u.update_id);
    inflight++; maxInflight = Math.max(maxInflight, inflight);
    await new Promise((r) => setTimeout(r, 3));
    inflight--;
    if (!url.includes('?k=s%C6%B0cret') && !url.includes('?secret=s%C6%B0cret') && !url.includes('?k=secret-token-ascii-123')) gasReplies.unshift('unauthorized');
    return new Response('', { status: 302, headers: { location: 'https://g/echo?n=' + n } });
  }
  const n = Number(new URL(url).searchParams.get('n'));
  const ok = n ? 'batch:' + Array(n).fill('ok').join(',') : 'ok';
  const r = gasReplies.length ? gasReplies.shift() : 'a\\x22userHtml\\x22:\\x22' + ok + '\\x22b';
  return new Response(r);
};

/** In-memory Durable Object storage + namespace stand-in (one object; alarms fire when drain() is called). */
function gateNs(envRef) {
  const map = new Map();
  let alarmAt = null;
  const storage = {
    async get(k) { return structuredClone(map.get(k)); },
    async put(k, v) { map.set(k, structuredClone(v)); },
    async delete(k) { return map.delete(k); },
    async list({ prefix, limit }) {
      const keys = [...map.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit ?? Infinity);
      return new Map(keys.map((k) => [k, structuredClone(map.get(k))]));
    },
    async getAlarm() { return alarmAt; },
    async setAlarm(t) { alarmAt = t; },
  };
  let obj = null;
  const ns = {
    map, down: false,
    idFromName: (n) => n,
    get() {
      obj = obj || new GasGate({ storage }, envRef());
      return { fetch: async (url, init) => { if (ns.down) throw new Error('gate down'); return obj.fetch(new Request(url, init)); } };
    },
    evict() { obj = null; },
    alarmAt: () => alarmAt,
    async drain() {
      while (alarmAt != null && alarmAt <= T) { alarmAt = null; ns.get(); await obj.alarm(); }
    },
  };
  return ns;
}

const K = 'sưcret';
let env;
env = { EXEC_URL: 'https://s/exec', DB: d1(), FAULT_UPDATE_IDS: '20, 30:6, 100', K_SHA256: createHash('sha256').update(K).digest('hex') };
env.GATE = gateNs(() => env);

const msg = (id, chat) => ({ update_id: id, message: { message_id: id, chat: { id: chat ?? id, type: 'private' }, text: 't' + id } });
async function postRaw(e, upd, k = K, drain = true) {
  const res = await worker.fetch(new Request('https://p/?k=' + encodeURIComponent(k), { method: 'POST', body: JSON.stringify(upd) }), e, { waitUntil() {} });
  if (drain) await e.GATE.drain();
  return res;
}
const post = (e, id, k = K, drain = true, chat) => postRaw(e, msg(id, chat), k, drain);
async function cron(e) { const w = []; await worker.scheduled({}, e, { waitUntil: (p) => w.push(p) }); await Promise.all(w); await e.GATE.drain(); }
/** Let every retry come due, one backoff step at a time. */
async function settle(e) { for (let i = 0; i < 8 && e.GATE.alarmAt() != null; i++) { T = Math.max(T, e.GATE.alarmAt()); await e.GATE.drain(); } }
const rows = (e) => e.DB.raw.prepare('SELECT update_id, tries, status, last_reply, first_error, q FROM queue ORDER BY update_id').all().map((r) => ({ ...r }));
const row = (id) => rows(env).find((r) => r.update_id === id);

// happy path: 200, one GAS call, no D1 row, gate empty
let res = await post(env, 10);
assert.equal(res.status, 200); assert.equal(gasCalls, 1); assert.equal(rows(env).length, 0); assert.equal(env.GATE.map.size, 0);
// wrong / missing secret: 403, Apps Script never called, nothing held
gasCalls = 0;
assert.equal((await post(env, 11, 'nope')).status, 403); assert.equal(rows(env).length, 0); assert.equal(gasCalls, 0);
assert.equal((await post(env, 11, '')).status, 403); assert.equal(gasCalls, 0);
assert.equal((await worker.fetch(new Request('https://p/stats?k=x'), env, {})).status, 403);
assert.equal((await worker.fetch(new Request('https://p/stats'), env, {})).status, 403);
assert.equal((await post({ ...env, K_SHA256: '' }, 12)).status, 403, 'no K_SHA256 fails closed');
assert.equal((await post(env, 13, K.toUpperCase())).status, 403);
assert.equal(env.GATE.map.size, 0); assert.equal(gasCalls, 0);
assert.equal((await worker.fetch(new Request('https://p/?secret=' + encodeURIComponent(K), { method: 'POST', body: JSON.stringify(msg(14)) }), env, { waitUntil() {} })).status, 200);
await env.GATE.drain(); assert.equal(gasCalls, 1);
// fault x2: first try and first retry fail without GAS, second retry (after 5 s + 10 s) delivers
gasCalls = 0;
await post(env, 20); assert.equal(gasCalls, 0); assert.equal(row(20).status, 'pending'); assert.equal(row(20).last_reply, 'fault'); assert.ok(row(20).q.includes('k='));
assert.equal(env.GATE.alarmAt(), T + 5000);
advance(4999); await env.GATE.drain(); assert.equal(row(20).tries, 0);
advance(1); await env.GATE.drain(); assert.equal(row(20).tries, 1); assert.equal(row(20).status, 'pending');
advance(10000); await env.GATE.drain(); assert.equal(row(20).status, 'delivered'); assert.equal(row(20).tries, 2); assert.equal(gasCalls, 1); assert.equal(row(20).q, null);
// fault x6: lost after 5 retries (~3.8 min), GAS never called, query string dropped, chat unblocked
gasCalls = 0;
await post(env, 30); await settle(env);
assert.equal(row(30).status, 'lost'); assert.equal(row(30).tries, 5); assert.equal(gasCalls, 0); assert.equal(row(30).q, null); assert.equal(env.GATE.map.size, 0);
// GAS says retry: recorded, delivered on the retry
gasReplies = ['retry'];
await post(env, 40); assert.equal(row(40).last_reply, 'retry'); await settle(env); assert.equal(row(40).status, 'delivered');
// Apps Script error page: first_error keeps the readable message, also after delivery
gasReplies = ['<!DOCTYPE html><html><head><style>x{}</style><script>var a=1</script></head><body><div>Exception: Lock timeout: another process was holding the lock for too long.</div></body></html>'];
await post(env, 50);
assert.equal(row(50).last_reply, 'DOCTYPE htmlhtml');
assert.equal(row(50).first_error, 'Exception: Lock timeout: another process was holding the lock for too long.');
await settle(env); assert.equal(row(50).status, 'delivered'); assert.equal(row(50).first_error, 'Exception: Lock timeout: another process was holding the lock for too long.');
// order within a chat: 100 (chat 7) fails twice; 101 (/undo, chat 7) and 103 (button press in chat 7) wait for it,
// 102 (chat 8) does not; the gate is evicted mid-way and resumes from storage
gasCalls = 0; order = [];
await post(env, 100, K, false, 7);
await post(env, 101, K, false, 7);
await post(env, 102, K, false, 8);
await postRaw(env, { update_id: 103, callback_query: { id: 'x', from: { id: 7 }, message: { message_id: 1, chat: { id: 7 } }, data: 'ok' } }, K, false);
await env.GATE.drain();
assert.deepEqual(order, [102]);
advance(5000); await env.GATE.drain(); assert.deepEqual(order, [102]);
env.GATE.evict();
await settle(env);
assert.deepEqual(order, [102, 100, 101, 103]); assert.equal(env.GATE.map.size, 0); assert.equal(row(100).status, 'delivered');
// same chat, posted out of order: delivered in update_id order, in one batch call
gasCalls = 0; maxInflight = 0; order = []; sizes = [];
const same = [205, 201, 204, 202, 203];
for (const id of same) await post(env, id, K, false, 9);
await env.GATE.drain();
assert.deepEqual(order, [201, 202, 203, 204, 205]); assert.equal(maxInflight, 1); assert.deepEqual(sizes, [5]);
// burst of 30 from 30 chats: all held before 200, never more than 2 GAS calls in flight, oldest first, no D1 rows
gasCalls = 0; maxInflight = 0; order = [];
const ids = Array.from({ length: 30 }, (_, i) => 1000 + i);
const got = await Promise.all(ids.slice().reverse().map((id) => post(env, id, K, false)));
assert.ok(got.every((r) => r.status === 200)); assert.equal(env.GATE.map.size, 30); assert.equal(gasCalls, 0);
await env.GATE.drain();
assert.equal(gasCalls, 30); assert.equal(maxInflight, 2); assert.deepEqual(order, ids); assert.equal(env.GATE.map.size, 0);
assert.equal(rows(env).filter((r) => r.update_id >= 1000).length, 0);
// two chats, 15 each, interleaved: 2 in flight, each chat in order
maxInflight = 0; order = [];
for (let i = 0; i < 30; i++) await post(env, 2000 + i, K, false, i % 2 ? 11 : 12);
await env.GATE.drain();
assert.equal(maxInflight, 2);
for (const c of [0, 1]) { const mine = order.filter((id) => id % 2 === c); assert.deepEqual(mine, mine.slice().sort((a, b) => a - b)); }
// the same update twice (Telegram resend) is held once
gasCalls = 0;
await post(env, 60, K, false); await post(env, 60, K, false); assert.equal(env.GATE.map.size, 1);
await env.GATE.drain(); assert.equal(gasCalls, 1);
// gate unreachable: still 200, update parked in D1, cron hands it over once the gate is back
env.GATE.down = true;
assert.equal((await post(env, 70, K, false)).status, 200);
assert.equal(row(70).status, 'parked'); assert.equal(row(70).last_reply, 'gate'); assert.match(row(70).first_error, /gate down/);
await assert.rejects(cron(env));
env.GATE.down = false;
await cron(env); assert.equal(row(70).status, 'delivered');
await cron(env); assert.equal(env.GATE.map.size, 0);
// stats
const s = await (await worker.fetch(new Request('https://p/stats?k=' + encodeURIComponent(K)), env, {})).json();
assert.deepEqual([s.pending, s.parked, s.delivered, s.lost, s.gate_queue, s.gate_retrying], [0, 0, 5, 1, 0, 0]);
assert.ok('first_error' in s.lost_recent[0]);
// junk body ignored
const j = await worker.fetch(new Request('https://p/?k=' + encodeURIComponent(K), { method: 'POST', body: 'xx' }), env, { waitUntil() {} });
assert.equal(j.status, 200); assert.equal(env.GATE.map.size, 0);
// batches: 7 queued in one chat go as 5 + 2, in order
gasCalls = 0; order = []; sizes = [];
for (let i = 0; i < 7; i++) await post(env, 3000 + i, K, false, 21);
await env.GATE.drain();
assert.deepEqual(sizes, [5, 2]); assert.deepEqual(order, [3000, 3001, 3002, 3003, 3004, 3005, 3006]); assert.equal(env.GATE.map.size, 0);
// partial batch: ok, retry, skip -> first done, second retried alone after 5 s, third waits for it
order = []; sizes = [];
gasReplies = ['batch:ok,retry,skip'];
for (const id of [3100, 3101, 3102]) await post(env, id, K, false, 22);
await env.GATE.drain();
assert.deepEqual(order, [3100, 3101, 3102]); assert.equal(env.GATE.map.size, 2);
assert.equal(row(3100), undefined); assert.equal(row(3101).status, 'pending'); assert.equal(row(3101).last_reply, 'retry'); assert.equal(row(3102), undefined);
assert.equal(env.GATE.alarmAt(), T + 5000);
advance(5000); await env.GATE.drain();
assert.deepEqual(sizes, [3, 1, 1]); assert.deepEqual(order, [3100, 3101, 3102, 3101, 3102]);
assert.equal(row(3101).status, 'delivered'); assert.equal(env.GATE.map.size, 0);
// budget: batch:ok,skip,skip -> the skipped ones go in the next call, untouched (no D1 row)
order = []; sizes = [];
gasReplies = ['batch:ok,skip,skip'];
for (const id of [3200, 3201, 3202]) await post(env, id, K, false, 23);
await env.GATE.drain();
assert.deepEqual(sizes, [3, 2]); assert.deepEqual(order, [3200, 3201, 3202, 3201, 3202]); assert.equal(env.GATE.map.size, 0);
assert.equal(row(3201), undefined);
// a reply that is not a batch answer (old script's plain ok, lock error page) fails the first job only; it is retried alone
order = []; sizes = [];
gasReplies = ['a\\x22userHtml\\x22:\\x22ok\\x22b'];
for (const id of [3300, 3301]) await post(env, id, K, false, 24);
await env.GATE.drain();
assert.equal(row(3300).last_reply, 'nobatch'); assert.equal(row(3301), undefined); assert.equal(env.GATE.map.size, 2);
gasReplies = ['<!DOCTYPE html><html><body><div>Exception: Lock timeout</div></body></html>'];
advance(5000); await env.GATE.drain();
assert.equal(row(3300).tries, 1); assert.equal(row(3300).first_error, 'plain ok to a batch');
await settle(env);
assert.equal(row(3300).status, 'delivered'); assert.equal(env.GATE.map.size, 0);
assert.deepEqual(sizes, [2, 1, 1, 1]); assert.deepEqual(order, [3300, 3301, 3300, 3300, 3301]);
// HTML-wrapped batch answer with an unknown status counts as a failure of that job
gasReplies = ['x\\x22userHtml\\x22:\\x22batch:ok,no_token\\x22y'];
for (const id of [3400, 3401]) await post(env, id, K, false, 25);
await env.GATE.drain();
assert.equal(row(3400), undefined); assert.equal(row(3401).last_reply, 'no_token');
await settle(env); assert.equal(row(3401).status, 'delivered');

// GAS unauthorized must NOT be silently marked delivered; it retries and ends as lost
gasReplies = ['unauthorized', 'unauthorized', 'unauthorized', 'unauthorized', 'unauthorized', 'unauthorized'];
await post(env, 3500, K, true, 26);
await settle(env);
assert.equal(row(3500).status, 'lost');
assert.equal(row(3500).last_reply, 'unauthorized');

// WEBHOOK_SECRET mode: accepts X-Telegram-Bot-Api-Secret-Token header (ASCII per Telegram spec),
// never stores ?k= in D1/DO, still forwards ?k= to GAS
const K_ASCII = 'secret-token-ascii-123';
const envSec = { EXEC_URL: 'https://s/exec', DB: d1(), WEBHOOK_SECRET: K_ASCII, FAULT_UPDATE_IDS: '3600:1' };
envSec.GATE = gateNs(() => envSec);
const secReq = new Request('https://p/', {
  method: 'POST',
  headers: { 'X-Telegram-Bot-Api-Secret-Token': K_ASCII },
  body: JSON.stringify(msg(3600, 27))
});
assert.equal((await worker.fetch(secReq, envSec, { waitUntil() {} })).status, 200);
await envSec.GATE.drain();
const secRow = rows(envSec).find((r) => r.update_id === 3600);
assert.equal(secRow.status, 'pending');
assert.equal(secRow.q, '', 'secret query must not be stored in D1 when WEBHOOK_SECRET is bound');
await settle(envSec);
assert.equal(rows(envSec).find((r) => r.update_id === 3600).status, 'delivered');
// Wrong header rejected with 403
const badHdr = new Request('https://p/', {
  method: 'POST',
  headers: { 'X-Telegram-Bot-Api-Secret-Token': 'wrong' },
  body: JSON.stringify(msg(3601, 27))
});
assert.equal((await worker.fetch(badHdr, envSec, { waitUntil() {} })).status, 403);

console.log('proxy tests ok');
