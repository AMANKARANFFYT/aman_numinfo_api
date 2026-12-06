// Shared number-check logic (offline, public metadata only)
const fs = require('fs');
const path = require('path');
const { parsePhoneNumberFromString } = require('libphonenumber-js/max');

const DEFAULT_COUNTRY = process.env.DEFAULT_COUNTRY || 'IN';
let series = {};
try { series = JSON.parse(fs.readFileSync(path.join(__dirname, 'carriers.json'), 'utf8')).series || {}; } catch (e) {}

function patternFlags(d) {
  const f = [];
  if (/(\d)\1{5,}/.test(d)) f.push('repeated digits');
  const tail = d.slice(-6);
  if ('01234567890123456789'.includes(tail) || '98765432109876543210'.includes(tail)) f.push('sequential digits');
  if (new Set(d).size <= 3) f.push('very few unique digits');
  return f;
}

function spamScore(f) {
  return Math.min(100, (f.includes('repeated digits') ? 40 : 0) + (f.includes('sequential digits') ? 30 : 0) + (f.includes('very few unique digits') ? 30 : 0));
}
function lookupCarrier(nn) {
  for (let l = 6; l >= 2; l--) { const h = series[nn.slice(0, l)]; if (h) return h; }
  return null;
}

function check(input) {
  const raw = String(input || '').trim();
  if (!raw || raw.length > 20) return { input: raw.slice(0, 20), valid: false, message: 'Invalid input' };
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 6) return { input: raw, valid: false, message: 'Number too short' };
  const p = parsePhoneNumberFromString(raw.startsWith('+') ? raw : digits, DEFAULT_COUNTRY);
  if (!p) return { input: raw, valid: false, message: 'Could not parse number' };
  const nn = p.nationalNumber;
  const hit = p.country === 'IN' ? lookupCarrier(nn) : null;
  return {
    input: raw,
    valid: p.isValid(),
    possible: p.isPossible(),
    country: p.country || null,
    countryCallingCode: '+' + p.countryCallingCode,
    lineType: p.getType() || 'unknown',
    carrier: hit ? { name: hit.carrier, circle: hit.circle || null, approximate: true } : null,
    timezone: p.country === 'IN' ? 'Asia/Kolkata' : null,
    patternFlags: patternFlags(nn),
    spamScore: spamScore(patternFlags(nn)),
    international: p.formatInternational(),
    national: p.formatNational(),
    e164: p.number,
    whatsappLink: 'https://wa.me/' + p.number.replace('+', ''),
    telegramLink: 'https://t.me/' + p.number
  };
}

module.exports = { check };
