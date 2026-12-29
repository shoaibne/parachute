'use strict';
/**
 * Your day, gathered from the places you already keep it, and the things you have Skydive do again and again.
 * It decides what goes on the list and what is only shown beside it. It never starts anything.
 */
const { doable } = require('./steps'), DAY = 864e5;
const pad = (n) => String(n).padStart(2, '0'), dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), clean = (s, n = 2000) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
/** Put this in front of a calendar entry and it is meant for Skydive, whatever it says. */
const MARK = /^\s*parachute\s*[:：–—-]\s*/i;
const EVERY = ['', 'day', 'weekday', 'week'];

class Day {
  constructor({ saved = {}, habits = [], now = Date.now } = {}) {
    this.now = now; const text = (x) => x && typeof x.text === 'string' && x.text.trim();
    this.date = typeof saved.date === 'string' ? saved.date : ''; this.items = (Array.isArray(saved.items) ? saved.items : []).filter((i) => text(i) && i.key).slice(0, 300);
    this.put = saved.put && typeof saved.put === 'object' ? { ...saved.put } : {}; this.done = saved.done && typeof saved.done === 'object' ? { ...saved.done } : {};
    this.habits = (Array.isArray(habits) ? habits : []).filter(text).slice(0, 300).map((h) => ({ text: h.text.slice(0, 2000), days: Array.isArray(h.days) ? h.days.filter((d) => typeof d === 'string').slice(-14) : [], every: EVERY.includes(h.every) ? h.every : '', on: Number(h.on) || 0, off: !!h.off })); this.roll();
  }
  get today() { return dayOf(this.now()); }
  /** A new day starts clean. What was done is remembered a while, so something you never ticked off elsewhere doesn't come back. */
  roll() {
    if (this.date === this.today) return false; this.date = this.today; this.items = []; this.put = {};
    for (const [k, d] of Object.entries(this.done)) if (!(Date.parse(d) > this.now() - 40 * DAY)) delete this.done[k]; return true;
  }
  save() { return { date: this.date, items: this.items, put: this.put, done: this.done }; }

  /** What one place says is on today. It replaces what that place said before. */
  bring(from, list) {
    this.roll(); const seen = new Set();
    this.items = this.items.filter((i) => i.from !== from).concat((list || []).map((e) => {
      const said = clean(e.title, 300), mark = MARK.test(said), title = clean(said.replace(MARK, '')); if (!title) return null; const at = !e.allDay && Number.isFinite(e.start) ? e.start : null;
      const key = `${from}:${e.id || norm(title)}:${e.start ? dayOf(e.start) : ''}`; if (seen.has(key)) return null; seen.add(key); const note = clean(e.notes, 400);
      return { key, from, text: title + (note && !norm(title).includes(norm(note)) ? (/[.!?…]$/.test(title) ? ' ' : '. ') + note : ''), at, end: Number.isFinite(e.end) ? e.end : null, invite: !!e.invite, mark, sure: from === 'reminders' || !!e.task };
    }).filter(Boolean)).slice(0, 300); return this.items.filter((i) => i.from === from).length;
  }
  forget(from) { this.items = this.items.filter((i) => i.from !== from); }
  /** Something Skydive can do, that is due now, and that you wrote yourself. An invitation from someone else is only ever shown. */
  fits(i) { return !i.invite && (i.mark || doable(i.text, i.sure)) && (!i.at || i.at <= this.now() + 6e5); }
  /** What should go on the list now, once: `on` says which are there already. */
  ready(on = () => false) {
    this.roll(); const out = [];
    for (const i of [...this.usual(true), ...this.items]) if (!this.put[i.key] && !this.done[i.key] && !on(i) && (i.from === 'usual' || this.fits(i))) { this.put[i.key] = 'on'; out.push(i); }
    return out;
  }
  /** Everything else about today, in order: what you can add with one click. */
  also(on = () => false) {
    const now = this.now(), rows = [...this.items.filter((i) => !(i.end && i.end < now && !this.fits(i))), ...this.usual(false)].filter((i) => !this.done[i.key] && this.put[i.key] !== 'gone' && !on(i));
    return rows.sort((a, b) => (a.from === 'usual') - (b.from === 'usual') || (a.at || 0) - (b.at || 0)).slice(0, 30);
  }
  take(key) { const i = [...this.items, ...this.usual(false), ...this.usual(true)].find((x) => x.key === key); if (i) this.put[key] = 'on'; return i || null; }
  /** You took it off the list: it stays off today. */
  leave(key) { if (key) this.put[key] = 'off'; }
  hide(key) { this.put[key] = 'gone'; if (String(key).startsWith('usual:')) { const h = this.habit(key.slice(6)); if (h) h.off = true; } }

  /* ---------- what you do again and again ---------- */
  habit(text) { const k = norm(text); return this.habits.find((h) => norm(h.text) === k); }
  /** A step was done. The same one on another day makes it a habit worth offering. */
  did({ text, key = '', from = '' }) {
    this.roll(); if (key) this.done[key] = this.today; if (from && from !== 'usual') return; const t = clean(text); if (!norm(t)) return;
    let h = this.habit(t); if (!h) { h = { text: t, days: [], every: '', on: 0, off: false }; this.habits.push(h); } if (h.days.at(-1) !== this.today) h.days = [...h.days, this.today].slice(-14); this.done['usual:' + norm(t)] = this.today;
    if (this.habits.length > 300) this.habits = this.habits.sort((a, b) => !!a.every - !!b.every || String(a.days.at(-1)).localeCompare(String(b.days.at(-1)))).slice(-300);
  }
  /** Once, every day, on weekdays, every week on this day, and back to once. */
  repeat(text) {
    const t = clean(text); if (!norm(t)) return ''; let h = this.habit(t); if (!h) { h = { text: t, days: [], every: '', on: 0, off: false }; this.habits.push(h); }
    h.every = EVERY[(EVERY.indexOf(h.every) + 1) % EVERY.length]; h.on = new Date(this.now()).getDay(); h.off = false; if (!h.every && !h.days.length) this.habits = this.habits.filter((x) => x !== h); else this.put['usual:' + norm(t)] ||= 'on'; return h.every;
  }
  every(text) { return this.habit(text)?.every || ''; }
  /** Those due today, or (with `due` off) those you have done on at least two other days lately and might want again. */
  usual(due) {
    const now = new Date(this.now()), wd = now.getDay(), item = (h) => ({ key: 'usual:' + norm(h.text), from: 'usual', text: h.text, at: null });
    if (due) return this.habits.filter((h) => h.every === 'day' || (h.every === 'weekday' && wd > 0 && wd < 6) || (h.every === 'week' && wd === h.on)).map(item);
    const lately = (h) => h.days.filter((d) => d !== this.today && Date.parse(d) > this.now() - 21 * DAY).length; return this.habits.filter((h) => !h.every && !h.off && lately(h) >= 2).sort((a, b) => lately(b) - lately(a)).slice(0, 3).map(item);
  }
}

/** Skydive typed your tasks into Parachute's box: one line with semicolons, or a few lines. "10:30 Team sync" keeps its time. */
function readTasks(text, now = Date.now()) {
  const parts = String(text || '').slice(0, 12000).split(/[;\n\r•]+/).map((s) => clean(s, 300).replace(/^(?:[-*–—]|\(?\d{1,2}[.)]|\[[ xX]?\])\s+/, '').trim()).filter((s) => /[\p{L}\p{N}]/u.test(s) && !/^(?:done|none|no tasks?|nothing|n\/a|(?:my |open )*tasks?(?: for today)?:?)[.!]?$/i.test(s));
  return parts.slice(0, 100).map((s) => {
    const x = /^(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*([ap]\.?m\.?)?\s*(?:(?:-|–|—|to)\s*\d{1,2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\.?)?)?\s*[-–—:,]?\s+(.+)$/i.exec(s); if (!x || (!x[2] && !x[3])) return { title: s, task: true };
    const h = (+x[1] % 12) + (/p/i.test(x[3] || '') || (!x[3] && +x[1] >= 12) ? 12 : 0), d = new Date(now); if (+x[1] > 23 || +(x[2] || 0) > 59) return { title: s, task: true }; d.setHours(!x[3] && +x[1] < 12 ? +x[1] : h, +(x[2] || 0), 0, 0); return { title: x[4], start: d.getTime(), task: true };
  });
}
module.exports = { Day, readTasks, dayOf, norm };
