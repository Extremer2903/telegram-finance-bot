// Queue proxy for Finbot Apps Script (Cloudflare Worker + Durable Object + D1).
// Telegram gets 200 once the update is held by the GasGate Durable Object (binding GATE),
// which forwards it to Apps Script in update_id order per chat, at most 2 calls at a time, up to
// 5 queued updates of one chat per call ({"batch": [...]}, answered "batch:ok,retry,skip"), and
// retries a failed try 5 times (5 s .. 45 s apart, alone) before marking it lost. Apps Script dedups
// by update_id. D1 (binding DB) records every update that needed a retry (pending, delivered,
// lost) and parks updates while the gate is unreachable; the 1-minute cron hands those back.
// Bindings: EXEC_URL (Apps Script /exec, no query), DB (D1), GATE (Durable Object GasGate),
// WEBHOOK_SECRET (recommended Worker Secret: authenticates X-Telegram-Bot-Api-Secret-Token or ?k=
// and appends ?k= when forwarding so no secret is ever stored in DO/D1), or legacy K_SHA256.
// FAULT_UPDATE_IDS (optional, test only): "id,id:n" fails the first n forwards without calling GAS.
// GET /stats returns queue counts (requires header or ?k= auth).
// first_error keeps a short plain-text extract of the first failing reply (e.g. an Apps Script error page).

// Apps Script wraps the body in an HTML page; the JSON there is \x22-escaped.
const HTML_OK = ['"userHtml":"ok"', '\\x22userHtml\\x22:\\x22ok\\x22'];
const TIMEOUT_MS = 25000;
// A batch call: Apps Script handles up to BATCH_MAX updates of one chat in order and answers one
// status each; it starts no new update after ~12 s, so a call stays well under BATCH_TIMEOUT_MS.
const BATCH_MAX = 5;
const BATCH_TIMEOUT_MS = 60000;
const MAX_RESENDS = 5;
// Apps Script runs one update at a time under a script lock (20 s wait) and caps running
// scripts per Google account, so every call goes through the GasGate Durable Object with at
// most GATE_PARALLEL in flight. One alarm run works for up to GATE_RUN_MS, then re-arms.
const GATE_PARALLEL = 2;
const RETRY_MS = [5000, 10000, 20000, 30000, 45000];
const GATE_RUN_MS = 5 * 60 * 1000;
const CRON_BATCH = 100;
const KEEP_DONE_MS = 7 * 24 * 3600 * 1000;

function isOk(t) {
  t = String(t || '');
  return t.trim() === 'ok' || HTML_OK.some((m) => t.indexOf(m) !== -1);
}

async function sha256Hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function authorized(env, req, u) {
  const secret = String(env.WEBHOOK_SECRET || '').trim();
  const want = String(env.K_SHA256 || '').trim().toLowerCase();
  const hdr = req && req.headers ? (req.headers.get('X-Telegram-Bot-Api-Secret-Token') || '') : '';
  const k = hdr || u.searchParams.get('k') || u.searchParams.get('secret') || '';
  if (!k) return false;
  if (secret) return (await sha256Hex(k)) === (await sha256Hex(secret));
  if (!want) return false;
  return (await sha256Hex(k)) === want;
}

/** Query string appended to EXEC_URL: prefers Worker Secret WEBHOOK_SECRET so D1/DO never store secrets. */
function forwardSearch(env, storedQ) {
  const secret = String(env.WEBHOOK_SECRET || '').trim();
  if (secret) return '?k=' + encodeURIComponent(secret);
  return String(storedQ || '');
}

/** Plain text of an error reply, at most 200 chars (script/style blocks and tags dropped). */
function errorText(t) {
  return String(t || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

function faultCount(env, updateId) {
  const spec = String(env.FAULT_UPDATE_IDS || '').trim();
  if (!spec) return 0;
  for (const part of spec.split(',')) {
    const [id, n] = part.trim().split(':');
    if (id && id === String(updateId)) return n ? parseInt(n, 10) || 0 : 2;
  }
  return 0;
}

/** One POST to Apps Script (following its 302 with a GET), capped at timeoutMs. Returns the reply text. */
async function forwardOnce(env, search, body, timeoutMs = TIMEOUT_MS) {
  const target = String(env.EXEC_URL).trim() + forwardSearch(env, search);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(target, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json' },
      redirect: 'manual',
      signal: ctl.signal,
    });
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location');
      if (!loc) return 'no location';
      const r2 = await fetch(loc, { redirect: 'follow', signal: ctl.signal });
      return r2.status === 200 ? await r2.text() : 'upstream2 ' + r2.status;
    }
    return r.status === 200 ? await r.text() : 'upstream ' + r.status;
  } catch (e) {
    return e && e.name === 'AbortError' ? 'timeout' : 'fetch error';
  } finally {
    clearTimeout(timer);
  }
}

/** attempt 0 is the first forward, 1..5 are cron resends. Returns a short reply tag. */
async function attempt(env, updateId, search, body, n) {
  if (n < faultCount(env, updateId)) return { tag: 'fault', text: 'fault' };
  const text = await forwardOnce(env, search, body);
  if (isOk(text)) return { tag: 'ok', text: '' };
  return { tag: String(text || '').trim().slice(0, 20).replace(/[^\w ]/g, '') || 'empty', text: errorText(text) };
}

/** Statuses of a batch reply ("batch:ok,retry,skip", plain or inside Apps Script's page), or null. */
function batchStatuses(t) {
  t = String(t || '');
  const m = t.trim().match(/^batch:([a-z_,]*)$/) || t.match(/userHtml(?:"|\\x22):(?:"|\\x22)batch:([a-z_,]*)/);
  return m ? m[1].split(',') : null;
}

/**
 * One call for several updates of one chat. Returns { statuses } (one per job; missing ones are
 * "skip"), or a failure tag like attempt(): any reply that is not a batch answer (an old script's
 * plain ok, a lock error page, a timeout) counts as a failed try of the first job only.
 */
async function attemptBatch(env, jobs) {
  const body = JSON.stringify({ batch: jobs.map((j) => JSON.parse(j.body)) });
  const text = await forwardOnce(env, jobs[0].q, body, BATCH_TIMEOUT_MS);
  const st = batchStatuses(text);
  if (st) return { statuses: jobs.map((_, i) => st[i] || 'skip') };
  if (isOk(text)) return { tag: 'nobatch', text: 'plain ok to a batch' };
  return { tag: String(text || '').trim().slice(0, 20).replace(/[^\w ]/g, '') || 'empty', text: errorText(text) };
}

/** The chat an update belongs to; updates without one never wait on others. */
function chatOf(update) {
  for (const k of ['message', 'edited_message', 'channel_post', 'edited_channel_post', 'my_chat_member', 'chat_member', 'chat_join_request']) {
    if (update[k] && update[k].chat) return 'c' + update[k].chat.id;
  }
  const cq = update.callback_query;
  if (cq) return 'c' + (cq.message && cq.message.chat ? cq.message.chat.id : cq.from && cq.from.id);
  return 'u' + update.update_id;
}

/** D1 is the record of updates that needed more than one try; a failed write there never stops delivery. */
async function record(env, sql, args) {
  try {
    await env.DB.prepare(sql).bind(...args).run();
  } catch (e) {
    console.log(JSON.stringify({ d1_error: String(e).slice(0, 200) }));
  }
}

const jobKey = (id) => 'job:' + String(id).padStart(20, '0');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The only caller of Apps Script. One instance (idFromName('gas')) holds every update until it is
 * delivered or lost, and works them oldest first with at most GATE_PARALLEL calls in flight, so a
 * burst never hits Apps Script's script lock (20 s) or its limit on scripts running at once.
 * Within a chat only the oldest held update may run: a later one never overtakes an earlier one
 * that is in flight or waiting to be retried (a /undo must not run before the entry it undoes).
 * A failed try is retried after RETRY_MS[n-1]; after MAX_RESENDS retries the update is marked lost.
 * One call may carry up to BATCH_MAX updates of the same chat (see pick).
 */
export class GasGate {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.jobs = null;
    this.inflight = new Set();
  }

  async load() {
    if (!this.jobs) this.jobs = new Map(await this.state.storage.list({ prefix: 'job:' }));
    return this.jobs;
  }

  async fetch(req) {
    const jobs = await this.load();
    if (req.method === 'GET') {
      const retrying = [...jobs.values()].filter((j) => j.n > 0).length;
      return new Response(JSON.stringify({ gate_queue: jobs.size, gate_retrying: retrying }));
    }
    const body = await req.json();
    for (const j of body.jobs || []) {
      const key = jobKey(j.update_id);
      if (jobs.has(key)) continue;
      const job = { update_id: j.update_id, chat: j.chat, q: j.q, body: j.body, n: 0, next_at: 0, parked: !!j.parked };
      await this.state.storage.put(key, job);
      jobs.set(key, job);
    }
    if (jobs.size && (await this.state.storage.getAlarm()) == null) await this.state.storage.setAlarm(Date.now());
    return new Response('queued');
  }

  /**
   * The next call: the oldest job that may run now (per chat only the first held job is a
   * candidate) plus, when that job is on its first try, up to BATCH_MAX - 1 jobs queued after it
   * in the same chat. A retried job always goes alone, so an old script that ignores batches
   * still gets every update. Returns keys in update_id order, or null.
   */
  pick(now) {
    const seen = new Set();
    const keys = [...this.jobs.keys()].sort();
    for (let i = 0; i < keys.length; i++) {
      const job = this.jobs.get(keys[i]);
      if (seen.has(job.chat)) continue;
      seen.add(job.chat);
      if (this.inflight.has(keys[i]) || job.next_at > now) continue;
      const out = [keys[i]];
      if (job.n === 0 && job.chat[0] === 'c' && faultCount(this.env, job.update_id) === 0) {
        for (let k = i + 1; k < keys.length && out.length < BATCH_MAX; k++) {
          const nx = this.jobs.get(keys[k]);
          if (nx.chat !== job.chat) continue;
          if (nx.n > 0 || this.inflight.has(keys[k]) || faultCount(this.env, nx.update_id) > 0) break;
          out.push(keys[k]);
        }
      }
      return out;
    }
    return null;
  }

  async run(keys) {
    if (keys.length > 1) {
      const batch = keys.map((k) => this.jobs.get(k));
      const r = await attemptBatch(this.env, batch);
      if (!r.statuses) return this.failed(keys[0], r);
      // Apps Script stops at the first update it could not handle; the rest come back as skip.
      for (let i = 0; i < keys.length; i++) {
        const st = r.statuses[i];
        if (st === 'ok') { await this.done(keys[i], 'ok'); continue; }
        if (st !== 'skip') await this.failed(keys[i], { tag: st.slice(0, 20), text: '' });
        break;
      }
      return;
    }
    const job = this.jobs.get(keys[0]);
    const r = await attempt(this.env, job.update_id, job.q, job.body, job.n);
    if (r.tag === 'ok') return this.done(keys[0], r.tag);
    return this.failed(keys[0], r);
  }

  async done(key, tag) {
    const job = this.jobs.get(key);
    if (job.n > 0 || job.parked) {
      await record(this.env, 'UPDATE queue SET status = \'delivered\', tries = ?, last_reply = ?, q = NULL, updated_at = ? WHERE update_id = ?',
        [job.n, tag, Date.now(), job.update_id]);
    }
    await this.state.storage.delete(key);
    this.jobs.delete(key);
  }

  async failed(key, r) {
    const job = this.jobs.get(key);
    const now = Date.now();
    if (job.n >= MAX_RESENDS) {
      await record(this.env, 'UPDATE queue SET status = \'lost\', tries = ?, last_reply = ?, q = NULL, updated_at = ? WHERE update_id = ?',
        [job.n, r.tag, now, job.update_id]);
      console.log(JSON.stringify({ update_id: job.update_id, status: 'lost', tries: job.n, reply: r.tag }));
      await this.state.storage.delete(key);
      this.jobs.delete(key);
      return;
    }
    if (job.n === 0) {
      await record(this.env,
        'INSERT INTO queue (update_id, body, q, tries, status, last_reply, first_error, created_at, updated_at) VALUES (?, ?, ?, 0, \'pending\', ?, ?, ?, ?) ' +
        'ON CONFLICT(update_id) DO UPDATE SET status = \'pending\', last_reply = excluded.last_reply, ' +
        'first_error = COALESCE(queue.first_error, excluded.first_error), updated_at = excluded.updated_at',
        [job.update_id, job.body, job.q, r.tag, r.text, now, now]);
      console.log(JSON.stringify({ update_id: job.update_id, retry: r.tag, error: r.text }));
    } else {
      await record(this.env, 'UPDATE queue SET tries = ?, last_reply = ?, updated_at = ? WHERE update_id = ?', [job.n, r.tag, now, job.update_id]);
    }
    job.n += 1;
    job.next_at = now + RETRY_MS[job.n - 1];
    await this.state.storage.put(key, job);
  }

  async alarm() {
    await this.load();
    const started = Date.now();
    const lane = async () => {
      while (Date.now() - started < GATE_RUN_MS) {
        const keys = this.pick(Date.now());
        if (keys === null) {
          if (!this.inflight.size) return;
          await sleep(200);
          continue;
        }
        for (const k of keys) this.inflight.add(k);
        try {
          await this.run(keys);
        } finally {
          for (const k of keys) this.inflight.delete(k);
        }
      }
    };
    await Promise.all(Array.from({ length: GATE_PARALLEL }, lane));
    const next = this.nextWake();
    if (next !== null) await this.state.storage.setAlarm(Math.max(Date.now(), next));
  }

  /** When the earliest runnable job comes due: only the first held job of each chat counts (the rest wait on it). */
  nextWake() {
    const seen = new Set();
    let next = null;
    for (const key of [...this.jobs.keys()].sort()) {
      const job = this.jobs.get(key);
      if (seen.has(job.chat)) continue;
      seen.add(job.chat);
      if (next === null || job.next_at < next) next = job.next_at;
    }
    return next;
  }
}

function gate(env) {
  return env.GATE.get(env.GATE.idFromName('gas'));
}

async function enqueue(env, jobs) {
  const r = await gate(env).fetch('https://gate/enqueue', { method: 'POST', body: JSON.stringify({ jobs }) });
  if (r.status !== 200) throw new Error('gate ' + r.status);
}

/** Cron: wake the gate (re-arms a lost alarm) and hand it updates parked while it was unreachable. */
async function cronTick(env) {
  const { results } = await env.DB.prepare(
    'SELECT update_id, body, q FROM queue WHERE status = \'parked\' ORDER BY update_id LIMIT ?'
  ).bind(CRON_BATCH).all();
  await enqueue(env, results.map((row) => {
    let update = {};
    try { update = JSON.parse(row.body); } catch (e) { /* kept as its own chat */ }
    return { update_id: row.update_id, chat: chatOf({ ...update, update_id: row.update_id }), q: row.q, body: row.body, parked: true };
  }));
  await env.DB.prepare('DELETE FROM queue WHERE status = \'delivered\' AND updated_at < ?').bind(Date.now() - KEEP_DONE_MS).run();
}

async function stats(env) {
  const { results } = await env.DB.prepare(
    'SELECT status, COUNT(*) AS n FROM queue GROUP BY status'
  ).all();
  const out = { pending: 0, parked: 0, delivered: 0, lost: 0 };
  for (const r of results) out[r.status] = r.n;
  const lost = await env.DB.prepare('SELECT update_id, tries, last_reply, first_error FROM queue WHERE status = \'lost\' ORDER BY update_id DESC LIMIT 20').all();
  out.lost_recent = lost.results;
  Object.assign(out, await (await gate(env).fetch('https://gate/size')).json());
  return out;
}

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (!(await authorized(env, req, u))) return new Response('forbidden', { status: 403 });
    if (req.method === 'GET' && u.pathname === '/stats') {
      return new Response(JSON.stringify(await stats(env)), { headers: { 'content-type': 'application/json' } });
    }
    if (req.method !== 'POST') return new Response('ok');
    if (!String(env.EXEC_URL || '').trim()) return new Response('no_exec', { status: 503 });
    const body = await req.text();
    let update;
    try {
      update = JSON.parse(body);
    } catch (e) {
      return new Response('ok');
    }
    const updateId = update && update.update_id;
    if (!Number.isInteger(updateId)) return new Response('ok');
    // When WEBHOOK_SECRET is bound on the Worker, never store ?k= in DO or D1.
    const storedQ = String(env.WEBHOOK_SECRET || '').trim() ? '' : u.search;
    // Held by the gate before Telegram gets 200; if the gate is unreachable the update is parked for the cron.
    try {
      await enqueue(env, [{ update_id: updateId, chat: chatOf(update), q: storedQ, body }]);
    } catch (e) {
      const now = Date.now();
      await env.DB.prepare(
        'INSERT OR IGNORE INTO queue (update_id, body, q, tries, status, last_reply, first_error, created_at, updated_at) VALUES (?, ?, ?, 0, \'parked\', \'gate\', ?, ?, ?)'
      ).bind(updateId, body, storedQ, String(e).slice(0, 200), now, now).run();
    }
    return new Response('ok');
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(cronTick(env));
  },
};
