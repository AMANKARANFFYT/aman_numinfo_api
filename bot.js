// NumCheck Bot v4. Env: BOT_TOKEN, ADMIN_ID (owner), API_URL + API_KEY (optional, uses the API), REPORT_HOUR
const fs = require('fs');
const dns = require('dns').promises;
const net = require('net');
const tls = require('tls');
const { Telegraf, Markup } = require('telegraf');
const { check } = require('./check');

const TOKEN = process.env.BOT_TOKEN;
const ADMIN = String(process.env.ADMIN_ID || '');
const API_URL = (process.env.API_URL || '').replace(/\/+$/, '');
const API_KEY = process.env.API_KEY || '';
const REPORT_HOUR = parseInt(process.env.REPORT_HOUR || '21', 10);
if (!TOKEN || TOKEN.includes('PUT_')) { console.log('config.env me BOT_TOKEN daalo (BotFather wala token)'); process.exit(1); }
const adminSet = ADMIN && !ADMIN.includes('PUT_');
if (!adminSet) console.log('Warning: ADMIN_ID set nahi hai, admin commands band rahenge');

const FILE = 'db.json';
let db = { users: {}, channels: [], force: false, limit: 20, total: 0, upi: '', price: '99 INR / 30 days', daily: { day: '', scans: 0, newUsers: 0 }, lastReport: '' };
try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch (e) {}
let saveTimer = null;
const flush = () => { try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db, null, 2)); fs.renameSync(FILE + '.tmp', FILE); } catch (e) { console.log('Save error:', e.message); } };
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 500); };
const today = () => new Date().toISOString().slice(0, 10);
const isAdmin = (ctx) => adminSet && String(ctx.from.id) === ADMIN;
const started = Date.now();
const bot = new Telegraf(TOKEN);
function bump(f, n = 1) { if (db.daily.day !== today()) db.daily = { day: today(), scans: 0, newUsers: 0 }; db.daily[f] += n; }

// ---------- languages ----------
const T = {
  en: {
    welcome: 'NumCheck Bot\nSend a phone number, or use the menu below.',
    limit: 'Daily limit reached. Invite friends for credits (/referral) or get /premium.',
    join: 'Join these channels first, then send again:',
    banned: 'You are banned.', muted: 'Too many messages. Try again in 10 minutes.',
    nonum: 'Send a phone number, e.g. 9876543210', nohist: 'No history.', cleared: 'History cleared.', ok: 'OK',
    help: 'NumCheck Bot - commands\n\nNumbers: send a number, /scan, /bulk, /history, /clearhistory\nAccount: /profile, /referral, /premium, /leaderboard, /lang\nTools: /ip /dns /ssl /whois /email /url /qr /username /weather /currency /yt',
    refText: (link, refs, cr) => `Invite friends: you get +5 credits per friend.\nLink: ${link}\nReferrals: ${refs} | Credits: ${cr}`,
    prem: (price, left) => `Premium: unlimited scans.\nPrice: ${price}${left}`, premPay: (id) => `\nPay via UPI, then send your ID (${id}) and the payment screenshot to the owner.`, premContact: '\nContact the owner to buy.',
    lblNew: 'New referral joined. +5 credits!', lbTitle: 'Top scanners', yourRank: 'Your rank'
  },
  hi: {
    welcome: 'NumCheck Bot\nKoi phone number bhejo, ya neeche menu use karo.',
    limit: 'Aaj ki limit khatam. Dost invite karke credits lo (/referral) ya /premium lo.',
    join: 'Pehle ye channels join karo, phir dobara bhejo:',
    banned: 'Aap banned ho.', muted: 'Bahut zyada messages. 10 minute baad try karo.',
    nonum: 'Phone number bhejo, jaise 9876543210', nohist: 'Koi history nahi.', cleared: 'History saaf ho gayi.', ok: 'Theek hai',
    help: 'NumCheck Bot - commands\n\nNumber: number bhejo, /scan, /bulk, /history, /clearhistory\nAccount: /profile, /referral, /premium, /leaderboard, /lang\nTools: /ip /dns /ssl /whois /email /url /qr /username /weather /currency /yt',
    refText: (link, refs, cr) => `Dost invite karo: har dost par +5 credits.\nLink: ${link}\nReferrals: ${refs} | Credits: ${cr}`,
    prem: (price, left) => `Premium: unlimited scans.\nPrice: ${price}${left}`, premPay: (id) => `\nUPI se pay karo, phir apni ID (${id}) aur payment screenshot owner ko bhejo.`, premContact: '\nKharidne ke liye owner se baat karo.',
    lblNew: 'Naya referral juda. +5 credits!', lbTitle: 'Top scanners', yourRank: 'Aapki rank'
  }
};
const LB = {
  en: { num: 'Number', country: 'Country', valid: 'Valid', possible: 'Possible', type: 'Line type', carrier: 'Carrier', na: 'not available', tz: 'Timezone', fmt: 'Format', spam: 'Spam score', flags: 'Flags', none: 'none', yes: 'yes', no: 'no', approx: 'approx.' },
  hi: { num: 'Number', country: 'Desh', valid: 'Valid', possible: 'Possible', type: 'Line type', carrier: 'Carrier', na: 'uplabdh nahi', tz: 'Timezone', fmt: 'Format', spam: 'Spam score', flags: 'Flags', none: 'koi nahi', yes: 'haan', no: 'nahi', approx: 'lagbhag' }
};
const PL = {
  en: { plan: 'Plan', free: 'Free', owner: 'Owner', prem: (d) => 'Premium until ' + d, today: 'Today', credits: 'Credits', scans: 'Total scans', refs: 'Referrals', lang: 'Language', unl: 'unlimited' },
  hi: { plan: 'Plan', free: 'Free', owner: 'Owner', prem: (d) => 'Premium ' + d + ' tak', today: 'Aaj', credits: 'Credits', scans: 'Total scans', refs: 'Referrals', lang: 'Bhasha', unl: 'unlimited' }
};
const lang = (ctx) => (db.users[String(ctx.from.id)] || {}).lang || 'en';
const tr = (ctx, k) => T[lang(ctx)][k];

// ---------- middleware: users, ban, spam mute ----------
const rate = new Map();
bot.use(async (ctx, next) => {
  if (!ctx.from) return;
  const id = String(ctx.from.id);
  const isNew = !db.users[id];
  const u = db.users[id] || (db.users[id] = {});
  const def = { name: '', scans: 0, day: today(), today: 0, credits: 0, premiumUntil: 0, lang: 'en', banned: false, mutedUntil: 0, refBy: null, refs: 0, history: [] };
  for (const k in def) if (!(k in u)) u[k] = def[k];
  u.name = ctx.from.first_name || u.name;
  if (isNew) bump('newUsers');
  if (!isAdmin(ctx)) {
    if (u.banned) return ctx.reply(tr(ctx, 'banned'));
    if (u.mutedUntil > Date.now()) return;
    const now = Date.now();
    const a = (rate.get(id) || []).filter((t) => now - t < 10000); a.push(now); rate.set(id, a);
    if (a.length > 12) { u.mutedUntil = now + 600000; save(); return ctx.reply(tr(ctx, 'muted')); }
  }
  save();
  return next();
});
setInterval(() => rate.clear(), 600000).unref();

// ---------- helpers ----------
const menu = (ctx) => {
  const hi = lang(ctx) === 'hi';
  return Markup.inlineKeyboard([
    [Markup.button.callback('Profile', 'prof'), Markup.button.callback('History', 'hist')],
    [Markup.button.callback('Referral', 'ref'), Markup.button.callback('Premium', 'prem')],
    [Markup.button.callback(hi ? 'Bhasha' : 'Language', 'lang'), Markup.button.callback('Tools', 'tools')],
    [Markup.button.callback('Help', 'help')]
  ]);
};
const withTimeout = (p, ms = 8000) => Promise.race([p, new Promise((_, rj) => setTimeout(() => rj(new Error('timeout')), ms))]);
async function getJson(u, ms) { const r = await withTimeout(fetch(u), ms); return { status: r.status, json: await r.json().catch(() => null) }; }
async function apiScan(n) {
  if (!API_URL) return check(n);
  try {
    const r = await withTimeout(fetch(API_URL + '/v1/scan?number=' + encodeURIComponent(n), { headers: { 'x-api-key': API_KEY } }).then((x) => x.json()), 6000);
    if (r && r.success && r.data) return r.data;
  } catch (e) {}
  return check(n);
}
async function adminApi(method, path, body) {
  if (!API_URL) throw new Error('API_URL set nahi hai (config.env)');
  const r = await withTimeout(fetch(API_URL + path, { method, headers: { 'x-api-key': API_KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), 8000);
  const j = await r.json();
  if (j.success === false) throw new Error(j.error || 'API error');
  return j;
}
async function notJoined(ctx) {
  if (!db.force || isAdmin(ctx)) return [];
  const miss = [];
  for (const ch of db.channels) {
    try {
      const m = await ctx.telegram.getChatMember(ch, ctx.from.id);
      if (!['member', 'administrator', 'creator'].includes(m.status)) miss.push(ch);
    } catch (e) {}
  }
  return miss;
}
function consume(u, ctx) {
  if (isAdmin(ctx) || u.premiumUntil > Date.now()) return true;
  if (u.day !== today()) { u.day = today(); u.today = 0; }
  if (u.today < db.limit) { u.today++; return true; }
  if (u.credits > 0) { u.credits--; return true; }
  return false;
}
function card(r, lg) {
  const b = LB[lg];
  if (!r.e164) return `${b.valid}: ${b.no} (${r.input})\n${r.message || ''}`.trim();
  const locked = (r.lockedFields || []);
  const pro = (f, v) => (locked.includes(f) ? 'Pro only' : v);
  return [
    `${b.num}: ${r.e164}`,
    `${b.country}: ${r.country || '?'} (${r.countryCallingCode})`,
    `${b.valid}: ${r.valid ? b.yes : b.no} | ${b.possible}: ${r.possible ? b.yes : b.no}`,
    `${b.type}: ${r.lineType}`,
    `${b.carrier}: ${r.carrier ? r.carrier.name + (r.carrier.circle ? ', ' + r.carrier.circle : '') + ' (' + b.approx + ')' : pro('carrier', b.na)}`,
    r.timezone || locked.includes('timezone') ? `${b.tz}: ${pro('timezone', r.timezone)}` : null,
    `${b.fmt}: ${r.international} | ${r.national}`,
    `${b.spam}: ${r.spamScore == null ? pro('spamScore', '-') : r.spamScore + '/100'}`,
    `${b.flags}: ${r.patternFlags ? (r.patternFlags.length ? r.patternFlags.join(', ') : b.none) : pro('patternFlags', '-')}`,
    r.whatsappLink ? `WhatsApp: ${r.whatsappLink}` : null,
    r.telegramLink ? `Telegram: ${r.telegramLink}` : null
  ].filter(Boolean).join('\n');
}
async function gate(ctx) {
  const miss = await notJoined(ctx);
  if (miss.length) { await ctx.reply(tr(ctx, 'join') + '\n' + miss.map((c) => 'https://t.me/' + c.slice(1)).join('\n')); return false; }
  return true;
}
async function doScan(ctx, text) {
  if (!(await gate(ctx))) return;
  const u = db.users[String(ctx.from.id)];
  if (!consume(u, ctx)) return ctx.reply(tr(ctx, 'limit'));
  const r = await apiScan(text);
  u.scans++; db.total++; bump('scans');
  u.history.unshift({ n: r.e164 || r.input, t: new Date().toISOString().slice(0, 16).replace('T', ' ') });
  u.history = u.history.slice(0, 20);
  save();
  const kb = r.e164 ? Markup.inlineKeyboard([[Markup.button.callback('JSON', 'j:' + r.e164)]]) : undefined;
  return ctx.reply(card(r, lang(ctx)), kb);
}
const arg = (ctx) => ctx.message.text.split(' ').slice(1).join(' ').trim();
const historyText = (ctx) => { const h = db.users[String(ctx.from.id)].history; return h.length ? h.map((x) => `${x.t}  ${x.n}`).join('\n') : tr(ctx, 'nohist'); };
function profileText(ctx) {
  const u = db.users[String(ctx.from.id)], p = PL[lang(ctx)];
  const prem = u.premiumUntil > Date.now();
  const plan = isAdmin(ctx) ? p.owner : prem ? p.prem(new Date(u.premiumUntil).toISOString().slice(0, 10)) : p.free;
  const used = u.day === today() ? u.today : 0;
  return `${p.plan}: ${plan}\n${p.today}: ${isAdmin(ctx) || prem ? used + ' (' + p.unl + ')' : used + '/' + db.limit}\n${p.credits}: ${u.credits}\n${p.scans}: ${u.scans}\n${p.refs}: ${u.refs}\n${p.lang}: ${u.lang === 'hi' ? 'Hindi' : 'English'}`;
}
async function refText(ctx) {
  const me = await ctx.telegram.getMe(), u = db.users[String(ctx.from.id)];
  return T[lang(ctx)].refText(`https://t.me/${me.username}?start=ref_${ctx.from.id}`, u.refs, u.credits);
}
async function showPremium(ctx) {
  const u = db.users[String(ctx.from.id)], t = T[lang(ctx)];
  const left = u.premiumUntil > Date.now() ? `\nActive until ${new Date(u.premiumUntil).toISOString().slice(0, 10)}` : '';
  if (!db.upi) return ctx.reply(t.prem(db.price, left) + t.premContact);
  const link = `upi://pay?pa=${db.upi}&pn=NumCheck&cu=INR`;
  return ctx.replyWithPhoto('https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=' + encodeURIComponent(link), { caption: t.prem(db.price, left) + t.premPay(ctx.from.id) });
}
function leaderboardText(ctx) {
  const all = Object.entries(db.users).sort((a, b) => b[1].scans - a[1].scans);
  const top = all.slice(0, 10).map(([, u], i) => `${i + 1}. ${(u.name || 'User').slice(0, 14)} - ${u.scans}`);
  const rank = all.findIndex(([id]) => id === String(ctx.from.id)) + 1;
  return `${T[lang(ctx)].lbTitle}\n${top.join('\n') || '-'}\n\n${T[lang(ctx)].yourRank}: ${rank}`;
}

// ---------- user commands ----------
bot.start(async (ctx) => {
  const u = db.users[String(ctx.from.id)];
  const m = /^ref_(\d+)$/.exec(ctx.startPayload || '');
  if (m && !u.refBy && u.scans === 0 && m[1] !== String(ctx.from.id) && db.users[m[1]]) {
    u.refBy = m[1]; db.users[m[1]].credits += 5; db.users[m[1]].refs++; save();
    ctx.telegram.sendMessage(m[1], T[db.users[m[1]].lang || 'en'].lblNew).catch(() => {});
  }
  return ctx.reply(tr(ctx, 'welcome'), menu(ctx));
});
bot.command('menu', (ctx) => ctx.reply(tr(ctx, 'welcome'), menu(ctx)));
bot.command('help', (ctx) => ctx.reply(tr(ctx, 'help')));
bot.command('profile', (ctx) => ctx.reply(profileText(ctx)));
bot.command('leaderboard', (ctx) => ctx.reply(leaderboardText(ctx)));
bot.command('scan', (ctx) => (arg(ctx) ? doScan(ctx, arg(ctx)) : ctx.reply('Use: /scan 9876543210')));
bot.command('bulk', async (ctx) => {
  if (!(await gate(ctx))) return;
  const nums = arg(ctx).split(/[\s,;]+/).filter(Boolean).slice(0, 20);
  if (!nums.length) return ctx.reply('Use: /bulk 9876543210 9123456780 ... (max 20)');
  const u = db.users[String(ctx.from.id)];
  const rows = ['input,e164,valid,country,lineType,carrier,spamScore,flags'], seen = new Set();
  let dup = 0;
  for (const n of nums) {
    const probe = check(n), key = probe.e164 || 'raw:' + n;
    if (seen.has(key)) { dup++; continue; }
    seen.add(key);
    if (!consume(u, ctx)) { await ctx.reply(tr(ctx, 'limit')); break; }
    const r = await apiScan(n); u.scans++; db.total++; bump('scans');
    rows.push([r.input, r.e164 || '', r.valid, r.country || '', r.lineType || '', r.carrier ? r.carrier.name : '', r.spamScore == null ? '' : r.spamScore, (r.patternFlags || []).join('|')].join(','));
  }
  save();
  if (rows.length > 1) await ctx.replyWithDocument({ source: Buffer.from(rows.join('\n')), filename: 'numcheck.csv' }, { caption: dup ? `Duplicates removed: ${dup}` : undefined });
});
bot.command('history', (ctx) => ctx.reply(historyText(ctx)));
bot.command('clearhistory', (ctx) => { db.users[String(ctx.from.id)].history = []; save(); ctx.reply(tr(ctx, 'cleared')); });
bot.command('referral', async (ctx) => ctx.reply(await refText(ctx)));
bot.command('lang', (ctx) => { const l = arg(ctx); if (!['en', 'hi'].includes(l)) return ctx.reply('Use: /lang en  or  /lang hi'); db.users[String(ctx.from.id)].lang = l; save(); ctx.reply(tr(ctx, 'ok')); });
bot.command('premium', showPremium);

// ---------- tools ----------
bot.command('ip', async (ctx) => {
  const ip = arg(ctx); if (!net.isIP(ip)) return ctx.reply('Use: /ip 8.8.8.8');
  try {
    const { json: r } = await getJson(`http://ip-api.com/json/${ip}?fields=status,country,regionName,city,isp,org,timezone,query`);
    if (!r || r.status !== 'success') return ctx.reply('Not found.');
    ctx.reply(`IP: ${r.query}\nCountry: ${r.country}\nRegion: ${r.regionName}\nCity: ${r.city} (approx.)\nISP: ${r.isp}\nOrg: ${r.org}\nTimezone: ${r.timezone}`);
  } catch (e) { ctx.reply('Lookup failed: ' + e.message); }
});
const domainOk = (d) => /^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/i.test(d);
bot.command('dns', async (ctx) => {
  const d = arg(ctx).toLowerCase(); if (!domainOk(d)) return ctx.reply('Use: /dns example.com');
  const out = [];
  for (const t of ['A', 'AAAA', 'MX', 'NS']) {
    try { const r = await withTimeout(dns.resolve(d, t)); out.push(t + ': ' + (t === 'MX' ? r.map((x) => x.exchange).join(', ') : r.join(', '))); } catch (e) {}
  }
  ctx.reply(out.length ? out.join('\n') : 'No records.');
});
bot.command('ssl', async (ctx) => {
  const h = arg(ctx).toLowerCase(); if (!domainOk(h)) return ctx.reply('Use: /ssl example.com');
  let done = false;
  const once = (m) => { if (!done) { done = true; ctx.reply(m); } };
  const s = tls.connect(443, h, { servername: h, timeout: 8000 }, () => {
    const c = s.getPeerCertificate(); s.end();
    const days = Math.floor((new Date(c.valid_to) - Date.now()) / 864e5);
    once(`Issuer: ${c.issuer && c.issuer.O}\nValid from: ${c.valid_from}\nValid to: ${c.valid_to} (${days} days left)\nAuthorized: ${s.authorized ? 'yes' : 'no'}`);
  });
  s.on('error', (e) => once('SSL check failed: ' + e.message));
  s.on('timeout', () => { s.destroy(); once('SSL check timed out.'); });
});
bot.command('whois', async (ctx) => {
  const d = arg(ctx).toLowerCase(); if (!domainOk(d)) return ctx.reply('Use: /whois example.com');
  try {
    const { status, json: j } = await getJson('https://rdap.org/domain/' + d, 10000);
    if (status === 404 || !j) return ctx.reply('Domain not found / not registered.');
    const ev = (j.events || []).reduce((o, e) => { o[e.eventAction] = e.eventDate; return o; }, {});
    const reg = (j.entities || []).find((e) => (e.roles || []).includes('registrar'));
    const fn = reg && reg.vcardArray && (reg.vcardArray[1] || []).find((x) => x[0] === 'fn');
    ctx.reply(`Domain: ${j.ldhName || d}\nRegistrar: ${fn ? fn[3] : '-'}\nCreated: ${ev.registration || '-'}\nExpires: ${ev.expiration || '-'}\nUpdated: ${ev['last changed'] || '-'}\nStatus: ${(j.status || []).join(', ') || '-'}`);
  } catch (e) { ctx.reply('WHOIS failed: ' + e.message); }
});
const DISPOSABLE = ['mailinator.com', 'tempmail.com', '10minutemail.com', 'guerrillamail.com', 'yopmail.com', 'trashmail.com', 'sharklasers.com', 'throwawaymail.com', 'temp-mail.org', 'getnada.com'];
bot.command('email', async (ctx) => {
  const e = arg(ctx).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return ctx.reply('Use: /email name@example.com');
  const dom = e.split('@')[1]; let mx = false;
  try { mx = (await withTimeout(dns.resolveMx(dom))).length > 0; } catch (x) {}
  ctx.reply(`Format: valid\nDomain: ${dom}\nMX records: ${mx ? 'yes' : 'no'}\nDisposable: ${DISPOSABLE.includes(dom) ? 'yes' : 'not in my list'}`);
});
bot.command('qr', (ctx) => { const t = arg(ctx); if (!t) return ctx.reply('Use: /qr text or link'); return ctx.replyWithPhoto('https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=' + encodeURIComponent(t)); });
const SHORT = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'cutt.ly', 'rb.gy', 'shorturl.at'];
bot.command('url', (ctx) => {
  let u; try { u = new URL(arg(ctx)); } catch (e) { return ctx.reply('Use: /url https://example.com'); }
  const f = [];
  if (u.protocol !== 'https:') f.push('not HTTPS');
  if (net.isIP(u.hostname)) f.push('IP address as host');
  if (u.href.includes('@')) f.push('contains @');
  if (u.hostname.includes('xn--')) f.push('punycode domain');
  if (SHORT.includes(u.hostname)) f.push('link shortener');
  if (u.hostname.split('.').length > 4) f.push('many subdomains');
  if (u.href.length > 120) f.push('very long URL');
  ctx.reply(`Host: ${u.hostname}\nWarnings: ${f.length ? f.join(', ') : 'none found'}\nThis is a basic check only, not a safety guarantee.`);
});
bot.command('username', async (ctx) => {
  const n = arg(ctx);
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(n)) return ctx.reply('Use: /username name');
  const chk = async (label, url) => {
    try { const { status } = await getJson(url); return `${label}: ${status === 404 ? 'available' : status === 200 ? 'taken' : 'unknown (' + status + ')'}`; } catch (e) { return `${label}: unknown`; }
  };
  const out = await Promise.all([chk('GitHub', 'https://api.github.com/users/' + n), chk('Reddit', `https://www.reddit.com/user/${n}/about.json`)]);
  ctx.reply(out.join('\n') + '\nIndicative only, sites may rate-limit.');
});
const WX = (c) => (c === 0 ? 'Clear' : c <= 3 ? 'Partly cloudy' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : c <= 86 ? 'Snow showers' : c >= 95 ? 'Thunderstorm' : 'Cloudy');
bot.command('weather', async (ctx) => {
  const q = arg(ctx); if (!q) return ctx.reply('Use: /weather Mumbai');
  try {
    const g = (await getJson('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(q))).json;
    const p = g && g.results && g.results[0]; if (!p) return ctx.reply('City not found.');
    const w = (await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`)).json;
    const c = w && w.current; if (!c) return ctx.reply('Weather not available.');
    ctx.reply(`${p.name}, ${p.country || ''}\n${WX(c.weather_code)}\nTemp: ${c.temperature_2m} C\nHumidity: ${c.relative_humidity_2m}%\nWind: ${c.wind_speed_10m} km/h`);
  } catch (e) { ctx.reply('Weather failed: ' + e.message); }
});
bot.command('currency', async (ctx) => {
  const m = /^([\d.,]+)\s+([a-z]{3})\s+(?:to\s+)?([a-z]{3})$/i.exec(arg(ctx));
  if (!m) return ctx.reply('Use: /currency 100 USD INR');
  const amt = parseFloat(m[1].replace(/,/g, '')), from = m[2].toUpperCase(), to = m[3].toUpperCase();
  if (!(amt > 0)) return ctx.reply('Amount galat hai.');
  try {
    const j = (await getJson('https://open.er-api.com/v6/latest/' + from)).json;
    if (!j || j.result !== 'success' || !j.rates[to]) return ctx.reply('Currency code galat ya rate nahi mila.');
    ctx.reply(`${amt} ${from} = ${(amt * j.rates[to]).toFixed(2)} ${to}\nRate: 1 ${from} = ${j.rates[to]} ${to}`);
  } catch (e) { ctx.reply('Currency failed: ' + e.message); }
});
bot.command('yt', async (ctx) => {
  const m = /(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/.exec(arg(ctx));
  if (!m) return ctx.reply('Use: /yt https://youtu.be/VIDEO_ID');
  try { await ctx.replyWithPhoto(`https://img.youtube.com/vi/${m[1]}/maxresdefault.jpg`); }
  catch (e) { try { await ctx.replyWithPhoto(`https://img.youtube.com/vi/${m[1]}/hqdefault.jpg`); } catch (x) { ctx.reply('Thumbnail nahi mila.'); } }
});

// ---------- buttons ----------
bot.action(/^j:(.+)/, async (ctx) => { await ctx.answerCbQuery(); ctx.reply('```json\n' + JSON.stringify(check(ctx.match[1]), null, 2) + '\n```', { parse_mode: 'Markdown' }); });
bot.action('hist', async (ctx) => { await ctx.answerCbQuery(); ctx.reply(historyText(ctx)); });
bot.action('ref', async (ctx) => { await ctx.answerCbQuery(); ctx.reply(await refText(ctx)); });
bot.action('prem', async (ctx) => { await ctx.answerCbQuery(); return showPremium(ctx); });
bot.action('prof', async (ctx) => { await ctx.answerCbQuery(); ctx.reply(profileText(ctx)); });
bot.action('help', async (ctx) => { await ctx.answerCbQuery(); ctx.reply(tr(ctx, 'help')); });
bot.action('lang', async (ctx) => { await ctx.answerCbQuery(); ctx.reply('Language / Bhasha', Markup.inlineKeyboard([[Markup.button.callback('English', 'l:en'), Markup.button.callback('Hindi', 'l:hi')]])); });
bot.action(/^l:(en|hi)$/, async (ctx) => { await ctx.answerCbQuery(); db.users[String(ctx.from.id)].lang = ctx.match[1]; save(); ctx.reply(tr(ctx, 'ok'), menu(ctx)); });
bot.action('tools', async (ctx) => { await ctx.answerCbQuery(); ctx.reply('/bulk numbers...\n/ip 8.8.8.8\n/dns example.com\n/ssl example.com\n/whois example.com\n/email a@b.com\n/url https://...\n/qr text\n/username name\n/weather Mumbai\n/currency 100 USD INR\n/yt youtube-link'); });

// ---------- owner/admin ----------
const admin = (fn) => (ctx) => (isAdmin(ctx) ? fn(ctx) : null);
const find = (id) => db.users[id];
bot.command('admin', admin((ctx) => ctx.reply('/stats /top /user id\n/broadcast text\n/ban id /unban id /unmute id\n/addch @ch /delch @ch /force on|off /limit n\n/credits id n /grant id days\n/setupi upi@id /setprice text\nAPI: /newkey name plan days /keys /revokekey id')));
bot.command('stats', admin((ctx) => {
  const d = db.daily.day === today() ? db.daily : { scans: 0, newUsers: 0 };
  ctx.reply(`Users: ${Object.keys(db.users).length} (new today: ${d.newUsers})\nScans: ${db.total} (today: ${d.scans})\nPremium: ${Object.values(db.users).filter((u) => u.premiumUntil > Date.now()).length}\nForce-join: ${db.force ? 'ON' : 'OFF'}\nChannels: ${db.channels.join(', ') || '-'}\nLimit/day: ${db.limit}\nAPI: ${API_URL || 'not connected (local mode)'}\nUptime: ${Math.floor((Date.now() - started) / 60000)}m`);
}));
bot.command('top', admin((ctx) => ctx.reply(Object.entries(db.users).sort((a, b) => b[1].scans - a[1].scans).slice(0, 10).map(([id, u], i) => `${i + 1}. ${u.name} (${id}) - ${u.scans}`).join('\n') || '-')));
bot.command('user', admin((ctx) => { const u = find(arg(ctx)); ctx.reply(u ? JSON.stringify({ ...u, history: u.history.length }, null, 2) : 'Not found'); }));
bot.command('broadcast', admin(async (ctx) => {
  const t = arg(ctx); if (!t) return ctx.reply('Use: /broadcast message');
  let ok = 0;
  for (const id of Object.keys(db.users)) { try { await ctx.telegram.sendMessage(id, t); ok++; } catch (e) {} await new Promise((r) => setTimeout(r, 50)); }
  ctx.reply('Sent: ' + ok);
}));
bot.command('ban', admin((ctx) => { const u = find(arg(ctx)); if (!u) return ctx.reply('Not found'); u.banned = true; save(); ctx.reply('Banned'); }));
bot.command('unban', admin((ctx) => { const u = find(arg(ctx)); if (!u) return ctx.reply('Not found'); u.banned = false; save(); ctx.reply('Unbanned'); }));
bot.command('unmute', admin((ctx) => { const u = find(arg(ctx)); if (!u) return ctx.reply('Not found'); u.mutedUntil = 0; save(); ctx.reply('Unmuted'); }));
bot.command('addch', admin((ctx) => { const c = arg(ctx); if (!/^@\w+$/.test(c)) return ctx.reply('Use: /addch @channel'); if (!db.channels.includes(c)) db.channels.push(c); save(); ctx.reply('Added. Make the bot admin in that channel.'); }));
bot.command('delch', admin((ctx) => { db.channels = db.channels.filter((c) => c !== arg(ctx)); save(); ctx.reply('Removed'); }));
bot.command('force', admin((ctx) => { db.force = arg(ctx) === 'on'; save(); ctx.reply('Force-join ' + (db.force ? 'ON' : 'OFF')); }));
bot.command('limit', admin((ctx) => { const n = parseInt(arg(ctx), 10); if (!n) return ctx.reply('Use: /limit 20'); db.limit = n; save(); ctx.reply('Limit ' + n); }));
bot.command('credits', admin((ctx) => { const [id, n] = arg(ctx).split(' '); const u = find(id); if (!u || isNaN(+n)) return ctx.reply('Use: /credits id n'); u.credits += +n; save(); ctx.reply('Credits: ' + u.credits); }));
bot.command('grant', admin((ctx) => { const [id, d] = arg(ctx).split(' '); const u = find(id); if (!u || !+d) return ctx.reply('Use: /grant id days'); u.premiumUntil = Math.max(Date.now(), u.premiumUntil) + d * 864e5; save(); ctx.reply('Premium until ' + new Date(u.premiumUntil).toISOString().slice(0, 10)); ctx.telegram.sendMessage(id, 'Premium activated.').catch(() => {}); }));
bot.command('setupi', admin((ctx) => { db.upi = arg(ctx); save(); ctx.reply('UPI set'); }));
bot.command('setprice', admin((ctx) => { db.price = arg(ctx); save(); ctx.reply('Price set'); }));
bot.command('newkey', admin(async (ctx) => {
  const [name, plan, days] = arg(ctx).split(/\s+/);
  if (!name) return ctx.reply('Use: /newkey name free|pro days');
  try { const j = await adminApi('POST', '/v1/admin/keys', { name, plan: plan || 'free', days: days || 0 }); ctx.reply(`Key for ${j.name} (${j.plan}):\n${j.key}\nid: ${j.id}\nSave it now, it cannot be shown again.`); }
  catch (e) { ctx.reply('Failed: ' + e.message); }
}));
bot.command('keys', admin(async (ctx) => {
  try { const j = await adminApi('GET', '/v1/admin/keys'); ctx.reply(j.keys.length ? j.keys.slice(0, 30).map((k) => `${k.id} | ${k.name} | ${k.plan}${k.revoked ? ' | REVOKED' : ''} | today ${k.usedToday}`).join('\n') : 'No keys.'); }
  catch (e) { ctx.reply('Failed: ' + e.message); }
}));
bot.command('revokekey', admin(async (ctx) => {
  const id = arg(ctx); if (!id) return ctx.reply('Use: /revokekey id');
  try { await adminApi('DELETE', '/v1/admin/keys?id=' + encodeURIComponent(id)); ctx.reply('Revoked'); } catch (e) { ctx.reply('Failed: ' + e.message); }
}));

// plain text number
bot.on('text', (ctx) => {
  const t = ctx.message.text;
  if (t.startsWith('/')) return;
  if (t.replace(/\D/g, '').length >= 7) return doScan(ctx, t);
  return ctx.reply(tr(ctx, 'nonum'), menu(ctx));
});

// daily report to the owner
setInterval(() => {
  if (!adminSet || new Date().getHours() !== REPORT_HOUR || db.lastReport === today()) return;
  db.lastReport = today(); save();
  const d = db.daily.day === today() ? db.daily : { scans: 0, newUsers: 0 };
  bot.telegram.sendMessage(ADMIN, `Daily report\nUsers: ${Object.keys(db.users).length} (new: ${d.newUsers})\nScans today: ${d.scans}\nPremium: ${Object.values(db.users).filter((u) => u.premiumUntil > Date.now()).length}`).catch(() => {});
}, 60000).unref();

bot.catch((err) => console.log('Error:', err.message));
bot.launch().then(() => console.log('Bot started'));
process.once('SIGINT', () => { flush(); bot.stop('SIGINT'); });
process.once('SIGTERM', () => { flush(); bot.stop('SIGTERM'); });
