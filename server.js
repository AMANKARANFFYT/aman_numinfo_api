// NumCheck API v4: plans, hashed keys, admin panel, IP block, alerts, OpenAPI.
// Env: PORT, API_KEY (owner key; auto-generated if missing), ALLOW_PUBLIC=true,
//      ALERT_BOT_TOKEN / ALERT_CHAT_ID (default: BOT_TOKEN / ADMIN_ID) for Telegram alerts
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { check } = require('./check');
const landing = require('./landing');

const read = (f) => { try { return fs.readFileSync(path.join(__dirname, f), 'utf8'); } catch (e) { return ''; } };
const panelHtml = read('panel.html');
const openapiJson = read('openapi.json');

const PORT = process.env.PORT || 3000;
const ALLOW_PUBLIC = process.env.ALLOW_PUBLIC === 'true';
const AT = process.env.ALERT_BOT_TOKEN || process.env.BOT_TOKEN || '';
const AC = process.env.ALERT_CHAT_ID || process.env.ADMIN_ID || '';
const alertOn = AT && AC && !AT.includes('PUT_') && !AC.includes('PUT_');
function alertOwner(text) {
  if (!alertOn) return;
  fetch('https://api.telegram.org/bot' + AT + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: AC, text }) }).catch(() => {});
}

// On Vercel the disk is read-only except /tmp (temporary). Owner key MUST come from the API_KEY env variable there.
const ON_VERCEL = !!process.env.VERCEL;
const NEEDS_ENV = ON_VERCEL && !process.env.API_KEY;
const DATA_DIR = ON_VERCEL ? '/tmp' : __dirname;
const KEYFILE = path.join(DATA_DIR, 'keys.json');
const USEFILE = path.join(DATA_DIR, 'usage.json');
const PLANS = {
  anon:  { daily: 20,       rpm: 10,  bulk: 3,  full: false },
  free:  { daily: 100,      rpm: 20,  bulk: 5,  full: false },
  pro:   { daily: 5000,     rpm: 120, bulk: 20, full: true },
  owner: { daily: Infinity, rpm: 600, bulk: 20, full: true }
};
const LOCKED = ['carrier', 'timezone', 'patternFlags', 'spamScore', 'whatsappLink', 'telegramLink'];
const started = Date.now();
let totalRequests = 0;

// ---------- storage (keys are stored as SHA-256 hashes) ----------
let store = { owner: null, keys: {}, blocked: [] };
try { store = { ...store, ...JSON.parse(fs.readFileSync(KEYFILE, 'utf8')) }; } catch (e) {}
const sha = (k) => crypto.createHash('sha256').update(String(k)).digest('hex');
const newKey = () => 'nc_' + crypto.randomBytes(12).toString('hex');
let migrated = false;
for (const k of Object.keys(store.keys)) {            // migrate old plain-text keys
  if (k.startsWith('nc_')) { store.keys[sha(k)] = { ...store.keys[k], prefix: k.slice(0, 7) + '...' }; delete store.keys[k]; migrated = true; }
}
function persist() {
  if (NEEDS_ENV) return;
  const o = { keys: store.keys, blocked: store.blocked };
  if (!process.env.API_KEY) o.owner = store.owner;
  fs.writeFileSync(KEYFILE + '.tmp', JSON.stringify(o, null, 2));
  fs.renameSync(KEYFILE + '.tmp', KEYFILE);
}
if (process.env.API_KEY) store.owner = process.env.API_KEY;
else if (!store.owner && !NEEDS_ENV) { store.owner = newKey(); console.log('OWNER KEY (save it now):', store.owner); }
if (!NEEDS_ENV && (migrated || !fs.existsSync(KEYFILE))) { try { persist(); } catch (e) { console.log('persist failed:', e.message); } }

let usage = {};
try { usage = JSON.parse(fs.readFileSync(USEFILE, 'utf8')); } catch (e) {}
let dirty = false;
const today = () => new Date().toISOString().slice(0, 10);
const saveUsage = () => { if (dirty) { try { fs.writeFileSync(USEFILE, JSON.stringify(usage)); dirty = false; } catch (e) {} } };
setInterval(saveUsage, 30000).unref();
setInterval(() => { const t = today(); for (const k in usage) if (usage[k].day !== t) delete usage[k]; dirty = true; }, 3600000).unref();
const minute = new Map();
setInterval(() => minute.clear(), 60000).unref();

function eq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
const findId = (id) => (id && String(id).length >= 6 ? Object.keys(store.keys).find((h) => h.startsWith(String(id))) : null);
const usedToday = (h) => (usage[h] && usage[h].day === today() ? usage[h].count : 0);
const posNum = (v) => (Number.isFinite(+v) && +v > 0 ? +v : null);

// ---------- helpers ----------
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-api-key',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'X-RateLimit-Limit, X-RateLimit-Remaining, X-Request-Id'
};
function readBody(req) {
  return new Promise((resolve, reject) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 10000) { reject(new Error('Body too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (e) { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}
function identify(req, url, ip) {
  const k = String(req.headers['x-api-key'] || url.searchParams.get('key') || '');
  if (!k) return ALLOW_PUBLIC ? { id: 'ip:' + ip, plan: 'anon', name: 'anonymous' } : null;
  if (eq(k, store.owner)) return { id: 'owner', plan: 'owner', name: 'owner', isOwner: true };
  const h = sha(k), r = store.keys[h];
  if (!r || r.revoked) return null;
  if (r.expires && r.expires < Date.now()) return { expired: true };
  return { id: h, plan: r.plan, name: r.name, expires: r.expires, rec: r };
}
function shape(d, plan) {
  if (PLANS[plan].full) return d;
  const o = { ...d };
  LOCKED.forEach((f) => { if (f in o) o[f] = null; });
  o.lockedFields = LOCKED;
  return o;
}
const publicRec = (h, v) => ({ id: h.slice(0, 12), prefix: v.prefix, name: v.name, plan: v.plan, created: v.created, expires: v.expires, revoked: v.revoked, daily: v.daily || null, rpm: v.rpm || null, usedToday: usedToday(h) });

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  const rid = crypto.randomBytes(6).toString('hex');
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
  let status = 200, planName = '-';
  const reply = (code, body, extra = {}) => {
    status = code;
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...CORS, 'X-Request-Id': rid, ...extra });
    res.end(JSON.stringify({ requestId: rid, ...body }, null, 2));
  };
  const fail = (code, errCode, msg, extra) => reply(code, { success: false, code: errCode, error: msg }, extra);
  const html = (body) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(body); };

  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    const url = new URL(req.url, 'http://x');
    let pathname = url.pathname;
    // Vercel rewrite passes the original path as ?__path=... (see vercel.json)
    if (url.searchParams.has('__path')) {
      pathname = '/' + decodeURIComponent(url.searchParams.get('__path')).replace(/^\/+/, '');
      url.searchParams.delete('__path');
    }
    const p = pathname.replace(/^\/v1/, '') || '/';
    totalRequests++;

    if (NEEDS_ENV && p !== '/health') return fail(500, 'NO_API_KEY', 'Set API_KEY in Vercel > Settings > Environment Variables, then redeploy.');

    if (req.method === 'GET' && !pathname.startsWith('/v1')) {
      if (p === '/' || p === '/docs') return html(landing);
      if (p === '/panel') return html(panelHtml);
    }
    if (p === '/openapi.json') { res.writeHead(200, { 'Content-Type': 'application/json', ...CORS }); return res.end(openapiJson); }
    if (p === '/health') return reply(200, { success: true, service: 'NumCheck API', version: '4.0.0', uptimeSec: Math.floor((Date.now() - started) / 1000) });

    // ----- auth -----
    const who = identify(req, url, ip);
    if (!who) return fail(401, 'INVALID_KEY', 'Invalid or missing API key. Send it in the x-api-key header.');
    if (who.expired) return fail(403, 'KEY_EXPIRED', 'This API key has expired. Contact the owner to renew.');
    if (store.blocked.includes(ip) && !who.isOwner) return fail(403, 'IP_BLOCKED', 'Your IP address is blocked.');
    planName = who.plan;
    const base = PLANS[who.plan];
    const rec = who.rec || {};
    const plan = { ...base, daily: posNum(rec.daily) || base.daily, rpm: posNum(rec.rpm) || base.rpm };

    // ----- limits -----
    const mk = who.id + ':' + Math.floor(Date.now() / 60000);
    const mc = (minute.get(mk) || 0) + 1; minute.set(mk, mc);
    if (mc > plan.rpm) return fail(429, 'RATE_LIMITED', 'Too many requests per minute. Slow down.', { 'Retry-After': '30' });
    const u = usage[who.id] && usage[who.id].day === today() ? usage[who.id] : (usage[who.id] = { day: today(), count: 0 });
    const cost = (n) => { if (u.count + n > plan.daily) return false; u.count += n; dirty = true; return true; };
    const limitHit = () => {
      if (who.plan === 'anon' || u.alerted) return;
      u.alerted = true; dirty = true;
      alertOwner('NumCheck alert: ' + who.name + ' (' + who.plan + ') reached the daily limit of ' + plan.daily + '.');
    };
    const left = () => (plan.daily === Infinity ? 'unlimited' : Math.max(0, plan.daily - u.count));
    const hdr = () => ({ 'X-RateLimit-Limit': String(plan.daily === Infinity ? 'unlimited' : plan.daily), 'X-RateLimit-Remaining': String(left()), 'X-Plan': who.plan });
    const meta = () => ({ plan: who.plan, remainingToday: left(), tookMs: Date.now() - t0, ...(plan.full ? {} : { upgrade: 'Upgrade to Pro for carrier, timezone, spam score, pattern flags and links.' }) });
    const dailyFail = () => { limitHit(); return fail(429, 'DAILY_LIMIT', 'Daily limit reached. Upgrade your plan or try tomorrow.', hdr()); };

    // ----- routes -----
    if (p === '/scan' && req.method === 'GET') {
      const number = url.searchParams.get('number');
      if (!number) return fail(400, 'MISSING_NUMBER', 'number parameter is required');
      if (!cost(1)) return dailyFail();
      return reply(200, { success: true, data: shape(check(number), who.plan), meta: meta() }, hdr());
    }
    if (p === '/bulk' && req.method === 'POST') {
      const b = await readBody(req);
      if (!Array.isArray(b.numbers) || !b.numbers.length) return fail(400, 'MISSING_NUMBERS', 'numbers array is required');
      if (b.numbers.length > plan.bulk) return fail(400, 'BULK_LIMIT', `Your plan allows max ${plan.bulk} numbers per request`);
      const seen = new Set(), items = []; let dup = 0;
      for (const n of b.numbers) {
        const r = check(n), key = r.e164 || 'raw:' + String(n).trim();
        if (seen.has(key)) { dup++; continue; }
        seen.add(key); items.push(r);
      }
      if (!cost(items.length)) return dailyFail();
      return reply(200, { success: true, count: items.length, duplicatesRemoved: dup, data: items.map((r) => shape(r, who.plan)), meta: meta() }, hdr());
    }
    if (p === '/usage' || p === '/stats') {
      const out = { success: true, plan: who.plan, name: who.name, usedToday: u.count, dailyLimit: plan.daily === Infinity ? 'unlimited' : plan.daily,
        remainingToday: left(), expires: who.expires ? new Date(who.expires).toISOString().slice(0, 10) : null };
      if (who.isOwner) Object.assign(out, { totalRequestsSinceStart: totalRequests, issuedKeys: Object.keys(store.keys).length, uptimeSec: Math.floor((Date.now() - started) / 1000) });
      return reply(200, out, hdr());
    }

    // ----- owner admin -----
    if (p.startsWith('/admin')) {
      if (!who.isOwner) return fail(403, 'FORBIDDEN', 'Owner key required');
      const method = req.method;
      if (p === '/admin/stats' && method === 'GET') {
        const ks = Object.entries(store.keys);
        return reply(200, { success: true, totalRequestsSinceStart: totalRequests, scansToday: Object.values(usage).filter((x) => x.day === today()).reduce((a, x) => a + x.count, 0),
          issuedKeys: ks.length, activeKeys: ks.filter(([, v]) => !v.revoked && (!v.expires || v.expires > Date.now())).length, blockedIps: store.blocked.length, alertsEnabled: !!alertOn, uptimeSec: Math.floor((Date.now() - started) / 1000) });
      }
      if (p === '/admin/keys' && method === 'GET')
        return reply(200, { success: true, count: Object.keys(store.keys).length, keys: Object.entries(store.keys).map(([h, v]) => publicRec(h, v)) });
      if (p === '/admin/keys' && method === 'POST') {
        const b = await readBody(req);
        const pl = b.plan || 'free';
        if (!['free', 'pro'].includes(pl)) return fail(400, 'BAD_PLAN', 'plan must be free or pro');
        const k = newKey(), h = sha(k);
        store.keys[h] = { prefix: k.slice(0, 7) + '...', name: String(b.name || 'user').slice(0, 40), plan: pl, created: Date.now(), expires: posNum(b.days) ? Date.now() + b.days * 864e5 : null, revoked: false, daily: posNum(b.daily), rpm: posNum(b.rpm) };
        persist();
        return reply(201, { success: true, key: k, note: 'Save this key now. It cannot be shown again.', ...publicRec(h, store.keys[h]) });
      }
      if (p === '/admin/keys' && method === 'DELETE') {
        const h = findId(url.searchParams.get('id')) || (url.searchParams.get('key') && store.keys[sha(url.searchParams.get('key'))] ? sha(url.searchParams.get('key')) : null);
        if (!h) return fail(404, 'NOT_FOUND', 'Key not found');
        store.keys[h].revoked = true; persist();
        return reply(200, { success: true, revoked: h.slice(0, 12) });
      }
      if (p === '/admin/keys/update' && method === 'POST') {
        const b = await readBody(req), h = findId(b.id);
        if (!h) return fail(404, 'NOT_FOUND', 'Key not found');
        const r = store.keys[h];
        if ('plan' in b) { if (!['free', 'pro'].includes(b.plan)) return fail(400, 'BAD_PLAN', 'plan must be free or pro'); r.plan = b.plan; }
        if ('daily' in b) r.daily = posNum(b.daily);
        if ('rpm' in b) r.rpm = posNum(b.rpm);
        if ('days' in b) r.expires = posNum(b.days) ? Date.now() + b.days * 864e5 : null;
        if ('name' in b) r.name = String(b.name).slice(0, 40);
        if ('revoked' in b) r.revoked = !!b.revoked;
        persist();
        return reply(200, { success: true, ...publicRec(h, r) });
      }
      if (p === '/admin/keys/rotate' && method === 'POST') {
        const b = await readBody(req), h = findId(b.id);
        if (!h) return fail(404, 'NOT_FOUND', 'Key not found');
        const k = newKey(), nh = sha(k);
        store.keys[nh] = { ...store.keys[h], prefix: k.slice(0, 7) + '...' };
        delete store.keys[h];
        if (usage[h]) { usage[nh] = usage[h]; delete usage[h]; dirty = true; }
        persist();
        return reply(200, { success: true, key: k, note: 'Old key stopped working. Save this one now.', ...publicRec(nh, store.keys[nh]) });
      }
      if (p === '/admin/blocked' && method === 'GET') return reply(200, { success: true, blocked: store.blocked });
      if ((p === '/admin/block' || p === '/admin/unblock') && method === 'POST') {
        const b = await readBody(req), v = String(b.ip || '').trim();
        if (!v || v.length > 45) return fail(400, 'BAD_IP', 'ip is required');
        if (p === '/admin/block') { if (v === ip) return fail(400, 'SELF_BLOCK', 'You cannot block your own IP.'); if (!store.blocked.includes(v)) store.blocked.push(v); }
        else store.blocked = store.blocked.filter((x) => x !== v);
        persist();
        return reply(200, { success: true, blocked: store.blocked });
      }
    }
    return reply(404, { success: false, code: 'NOT_FOUND', error: 'Route not found', path: p, method: req.method });
  } catch (e) {
    return fail(400, 'BAD_REQUEST', e.message);
  } finally {
    console.log(`${new Date().toISOString()} ${ip} ${req.method} ${req.url.split('?')[0]} ${status} ${planName} ${Date.now() - t0}ms`);
  }
});

process.on('uncaughtException', (e) => console.log('Error:', e.message));
if (require.main === module) {              // normal run: node server.js
  server.listen(PORT, () => console.log('NumCheck API v4 on port ' + PORT));
  const bye = () => { saveUsage(); process.exit(0); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
}
module.exports = (req, res) => server.emit('request', req, res);   // Vercel handler
