'use strict';
/**
 * Reads today out of a calendar address (iCalendar, RFC 5545): single events, repeating ones, and those that were
 * moved or cancelled. Works on text only. Fetching the address is up to the caller.
 */
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], DAY = 864e5;

/* ---------- dates: days are counted from 1 January 1970, so they can be added and compared ---------- */
const serial = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY);
const civil = (n) => { const t = new Date(n * DAY); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
const weekday = (n) => (((n + 4) % 7) + 7) % 7;
const monthDays = (y, m) => serial(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1) - serial(y, m, 1);

/* ---------- time zones ---------- */
/** Outlook names its zones its own way. */
const OUTLOOK = {
  'India Standard Time': 'Asia/Kolkata', 'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik', 'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest',
  'Romance Standard Time': 'Europe/Paris', 'Central European Standard Time': 'Europe/Warsaw', 'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kiev', 'GTB Standard Time': 'Europe/Bucharest', 'Russian Standard Time': 'Europe/Moscow',
  'Turkey Standard Time': 'Europe/Istanbul', 'Israel Standard Time': 'Asia/Jerusalem', 'Egypt Standard Time': 'Africa/Cairo', 'South Africa Standard Time': 'Africa/Johannesburg', 'E. Africa Standard Time': 'Africa/Nairobi', 'W. Central Africa Standard Time': 'Africa/Lagos',
  'Arabian Standard Time': 'Asia/Dubai', 'Arab Standard Time': 'Asia/Riyadh', 'Pakistan Standard Time': 'Asia/Karachi', 'Sri Lanka Standard Time': 'Asia/Colombo', 'Nepal Standard Time': 'Asia/Kathmandu', 'Bangladesh Standard Time': 'Asia/Dhaka',
  'SE Asia Standard Time': 'Asia/Bangkok', 'Singapore Standard Time': 'Asia/Singapore', 'China Standard Time': 'Asia/Shanghai', 'Taipei Standard Time': 'Asia/Taipei', 'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul', 'W. Australia Standard Time': 'Australia/Perth',
  'AUS Eastern Standard Time': 'Australia/Sydney', 'E. Australia Standard Time': 'Australia/Brisbane', 'Cen. Australia Standard Time': 'Australia/Adelaide', 'New Zealand Standard Time': 'Pacific/Auckland', 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver', 'US Mountain Standard Time': 'America/Phoenix', 'Pacific Standard Time': 'America/Los_Angeles', 'Alaskan Standard Time': 'America/Anchorage', 'Hawaiian Standard Time': 'Pacific/Honolulu', 'Atlantic Standard Time': 'America/Halifax',
  'E. South America Standard Time': 'America/Sao_Paulo', 'SA Pacific Standard Time': 'America/Bogota', 'Argentina Standard Time': 'America/Buenos_Aires', 'Central Standard Time (Mexico)': 'America/Mexico_City'
};
const clocks = new Map();
function clock(zone) {
  if (!clocks.has(zone)) { let f = null; try { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); } catch {} clocks.set(zone, f); }
  return clocks.get(zone);
}
const LOCAL = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
/** A zone this computer knows, or your own. */
const zoneOf = (id, home) => { const z = String(id || '').replace(/^"|"$/g, ''); return [OUTLOOK[z], z, z.split('/').slice(-2).join('/')].find((x) => x && clock(x)) || home; };
function wall(t, zone) { const p = {}; for (const { type, value } of clock(zone).formatToParts(new Date(t))) p[type] = +value; return { y: p.year, m: p.month, d: p.day, h: p.hour, i: p.minute, s: p.second }; }
/** The moment a clock on the wall in `zone` shows this. */
function moment({ y, m, d, h = 0, i = 0, s = 0 }, zone) {
  const want = Date.UTC(y, m - 1, d, h, i, s); let t = want;
  for (let k = 0; k < 3; k++) { const w = wall(t, zone), off = Date.UTC(w.y, w.m - 1, w.d, w.h, w.i, w.s) - want; if (!off) break; t -= off; }
  return t;
}

/* ---------- reading the file ---------- */
const plain = (v) => v.replace(/\\n/gi, ' ').replace(/\\([\\;,])/g, '$1').replace(/\s+/g, ' ').trim();
/** 20261229, 20261229T093000 or 20261229T093000Z */
function when(value, params, home) {
  const x = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/.exec(value.trim()); if (!x) return null;
  const p = { y: +x[1], m: +x[2], d: +x[3], h: +(x[4] || 0), i: +(x[5] || 0), s: +(x[6] || 0) };
  if (x[4] === undefined) return { ...p, allDay: true, zone: home, t: moment(p, home) };
  const zone = x[7] ? 'UTC' : params.TZID ? zoneOf(params.TZID, home) : home; return { ...p, allDay: false, zone, t: moment(p, zone) };
}
function length(v) { const x = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(v.trim()); return !x || x[1] === '-' ? 0 : ((+x[2] || 0) * 7 + (+x[3] || 0)) * DAY + (+x[4] || 0) * 36e5 + (+x[5] || 0) * 6e4 + (+x[6] || 0) * 1e3; }
function rule(v) {
  const r = {}; for (const part of v.split(';')) { const [k, x = ''] = part.split('='); r[k.trim().toUpperCase()] = x.trim().toUpperCase(); }
  const nums = (k) => (r[k] ? r[k].split(',').map(Number).filter(Number.isFinite) : null);
  if (['BYYEARDAY', 'BYWEEKNO', 'BYHOUR', 'BYMINUTE'].some((k) => r[k]) || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.FREQ)) return null; // rare, and better left out than shown on the wrong day
  return { freq: r.FREQ, every: Math.max(1, +r.INTERVAL || 1), count: +r.COUNT || 0, until: r.UNTIL || '', months: nums('BYMONTH'), dates: nums('BYMONTHDAY'), pos: nums('BYSETPOS'), start: Math.max(0, DAYS.indexOf(r.WKST || 'MO')),
    days: r.BYDAY ? r.BYDAY.split(',').map((d) => /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d.trim())).filter(Boolean).map((x) => ({ nth: +x[1] || 0, day: DAYS.indexOf(x[2]) })) : null };
}
function events(text, home) {
  const out = [], stack = []; let e = null;
  for (const line of String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const x = /^([A-Za-z0-9-]+)((?:;[^:;=]+=(?:"[^"]*"|[^:;]*))*):(.*)$/.exec(line); if (!x) continue; const name = x[1].toUpperCase(), value = x[3];
    if (name === 'BEGIN') { stack.push(value.trim().toUpperCase()); if (stack.at(-1) === 'VEVENT') e = { skip: [], extra: [] }; continue; }
    if (name === 'END') { if (stack.pop() === 'VEVENT' && e) { if (e.from && e.title && !e.off) out.push(e); e = null; } continue; }
    if (!e || stack.at(-1) !== 'VEVENT') continue; // an alarm inside an event has a text of its own
    const params = {}; for (const p of x[2].matchAll(/;([^:;=]+)=("[^"]*"|[^:;]*)/g)) params[p[1].toUpperCase()] = p[2];
    if (name === 'SUMMARY') e.title = plain(value).slice(0, 300); else if (name === 'UID') e.id = value.trim(); else if (name === 'DTSTART') e.from = when(value, params, home); else if (name === 'DTEND') e.to = when(value, params, home);
    else if (name === 'DURATION') e.lasts = length(value); else if (name === 'RRULE') { e.rule = rule(value); if (!e.rule) e.off = true; } else if (name === 'RECURRENCE-ID') e.instead = when(value, params, home);
    else if (name === 'EXDATE' || name === 'RDATE') e[name === 'EXDATE' ? 'skip' : 'extra'].push(...value.split(',').map((v) => when(v, params, home)).filter(Boolean));
    else if (name === 'STATUS') e.cancelled = /CANCELLED/i.test(value); else if (name === 'ORGANIZER' || name === 'ATTENDEE') e.invite = true;
  }
  return out;
}

/* ---------- repeating ---------- */
/** Is day `n` one the rule asks for, leaving aside when it ends? `first` is the day the event began. */
function fits(r, first, n) {
  const a = civil(first), b = civil(n), wd = weekday(n), some = (l, v) => !l || l.includes(v);
  if (r.months && !r.months.includes(b.m)) return false;
  if (r.freq === 'DAILY') return (n - first) % r.every === 0 && some(r.days?.map((d) => d.day), wd) && some(r.dates?.map((d) => (d < 0 ? monthDays(b.y, b.m) + 1 + d : d)), b.d);
  if (r.freq === 'WEEKLY') { const week = (x) => x - ((weekday(x) - r.start + 7) % 7); return ((week(n) - week(first)) / 7) % r.every === 0 && (r.days ? r.days.some((d) => d.day === wd) : wd === weekday(first)); }
  if (r.freq === 'MONTHLY' ? ((b.y - a.y) * 12 + b.m - a.m) % r.every : (b.y - a.y) % r.every || (!r.months && b.m !== a.m)) return false;
  const last = monthDays(b.y, b.m), one = serial(b.y, b.m, 1), hit = (d) => {
    const w = weekday(one + d - 1); if (r.dates && !r.dates.some((x) => (x < 0 ? last + 1 + x : x) === d)) return false;
    if (r.days) return r.days.some((x) => x.day === w && (!x.nth || (x.nth > 0 ? Math.ceil(d / 7) === x.nth : Math.ceil((last - d + 1) / 7) === -x.nth)));
    return r.dates ? true : d === a.d;
  };
  if (!hit(b.d)) return false; if (!r.pos) return true;
  const all = []; for (let d = 1; d <= last; d++) if (hit(d)) all.push(d); return r.pos.some((p) => all[p > 0 ? p - 1 : all.length + p] === b.d);
}
function occurs(r, first, n) {
  if (n < first) return false; if (n === first) return true; if (!fits(r, first, n)) return false; if (!r.count) return true; // the first day counts, whatever the rule says
  let c = 1; for (let k = first + 1; k <= n && c <= r.count; k++) if (fits(r, first, k)) c++; return c <= r.count;
}

/** What is on today: [{ id, title, start, end, allDay, invite }], earliest first. */
function today(text, now = Date.now(), home = LOCAL()) {
  const w = wall(now, home), n0 = serial(w.y, w.m, w.d), t0 = moment(w = { y: w.y, m: w.m, d: w.d }, home), t1 = moment(civil(n0 + 1), home), list = events(text, home), out = [];
  const same = (a, b) => (a.allDay || b.allDay ? a.y === b.y && a.m === b.m && a.d === b.d : a.t === b.t), moved = new Map(); for (const e of list) if (e.instead) moved.set(e.id, [...(moved.get(e.id) || []), e.instead]);
  for (const e of list) {
    if (e.cancelled) continue; const f = e.from, lasts = e.to ? (f.allDay ? (serial(e.to.y, e.to.m, e.to.d) - serial(f.y, f.m, f.d)) * DAY : e.to.t - f.t) : e.lasts || (f.allDay ? DAY : 0), first = serial(f.y, f.m, f.d), days = Math.max(1, Math.round(lasts / DAY));
    const add = (n) => { const c = civil(n), start = f.allDay ? moment(c, home) : moment({ ...c, h: f.h, i: f.i, s: f.s }, f.zone); if (f.allDay ? n <= n0 && n + days > n0 : start < t1 && (start >= t0 || start + lasts > t0)) out.push({ id: e.id || e.title, title: e.title, start, end: start + lasts, allDay: f.allDay, invite: !!e.invite }); };
    if (!e.rule) { add(first); } else {
      const u = e.rule.until && when(e.rule.until, {}, home), late = (at) => u && (u.allDay ? serial(at.y, at.m, at.d) > serial(u.y, u.m, u.d) : at.t > u.t);
      const back = Math.min(400, f.allDay ? days : Math.ceil(lasts / DAY) + 1); for (let n = n0 - back; n <= n0 + 1; n++) {
        if (!occurs(e.rule, first, n)) continue; const c = civil(n), at = { ...c, allDay: f.allDay, t: moment({ ...c, h: f.h, i: f.i, s: f.s }, f.zone) };
        if (!late(at) && !e.skip.some((x) => same(x, at)) && !(!e.instead && (moved.get(e.id) || []).some((x) => same(x, at)))) add(n);
      }
    }
    for (const x of e.extra) if (serial(x.y, x.m, x.d) !== first) add(serial(x.y, x.m, x.d));
  }
  return out.sort((a, b) => b.allDay - a.allDay || a.start - b.start).slice(0, 200);
}
/** A calendar address you pasted, made safe to open: https only. */
function address(s) { const t = String(s || '').trim().replace(/^webcals?:\/\//i, 'https://'); try { const u = new URL(t); return u.protocol === 'https:' && u.hostname.includes('.') ? u.href : ''; } catch { return ''; } }
module.exports = { today, address };
