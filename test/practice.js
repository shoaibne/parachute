// A pretend Skydive for tests of the whole app: the same answers the Mac layer gives, no Accessibility needed. Never shipped.
'use strict';
const { EventEmitter } = require('events'), fs = require('fs'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
class Practice extends EventEmitter {
  constructor() { super(); this.sees = true; this.st = 'closed'; this.box = ''; this.plan = () => { try { return JSON.parse(fs.readFileSync(process.env.PRACTICE_PLAN, 'utf8')); } catch { return {}; } }; if (this.plan().up) this.st = 'idle'; this.was = ''; this.t2 = setInterval(() => { const w = this.where(), j = JSON.stringify(w); if (j !== this.was) { this.was = j; this.emit('skydive', w); } }, 150); }
  log(s) { fs.appendFileSync(process.env.PRACTICE_LOG, s + '\n'); }
  now() { const s = this.plan().state; if (s === 'idle' && this.st === 'working') { this.st = 'idle'; clearTimeout(this.t); } return s || this.st; }
  where() { const s = this.now(), on = !['closed', 'hidden'].includes(s); return { running: s !== 'closed', shown: on, ...(on ? { x: 466, y: 2, width: 509, height: 116 } : {}) }; }
  async follow() { return this.where(); } async selection() { return this.plan().selected || ''; }
  async status() { return { canType: this.plan().trusted !== false }; } async askPermission() { this.log('ASKED'); }
  async apps() { const p = this.plan(), icon = (n) => (process.env.PRACTICE_ICONS && fs.existsSync(`${process.env.PRACTICE_ICONS}/${n}.png`) ? 'data:image/png;base64,' + fs.readFileSync(`${process.env.PRACTICE_ICONS}/${n}.png`).toString('base64') : ''); return ['Calculator', 'Mail', 'Numbers', 'Calendar', 'Notes'].map((name, z) => ({ id: name.toLowerCase(), name, z, pid: z + 1, icon: icon(name), badge: name === 'Mail' ? '3' : '', active: name === (p.front || 'Calculator') })); }
  async front() { const n = this.plan().front || 'Calculator'; return { id: n.toLowerCase(), name: n, title: this.plan().title || n }; } async activate(a) { this.log('WENT ' + a.name); } async show() { this.log('SHOW'); }
  async open(_t, link) { this.log(link ? 'LINK' : 'OPEN'); const p = this.plan(); if (p.missing) return { ok: false, why: 'missing' }; if (p.opens === false || (p.opens === 'link' && !link)) return { ok: true }; setTimeout(() => { this.st = 'idle'; }, p.slow || 10); return { ok: true }; }
  async look(_t, text) { const p = this.plan(), s = this.now(); return { running: s !== 'closed', shown: !['closed', 'hidden'].includes(s), state: s, asks: p.asks || '', note: s === 'working' ? p.note || '' : '', has: !!text && (p.box ?? this.box) === text, blank: !(p.box ?? this.box) }; }
  work(ms) { this.st = 'working'; clearTimeout(this.t); this.t = setTimeout(() => { this.st = 'idle'; }, ms); }
  async hand(_t, text) { const p = this.plan(); if (p.fail) { this.log('FAIL ' + p.fail); return { ok: false, why: p.fail }; } this.log('TYPED ' + text); clearTimeout(this.t); this.t = setTimeout(() => p.works !== false && this.work(p.ms || 1500), 150); return { ok: true, fixed: !!p.fixed }; }
  async say(_t, text) { const p = this.plan(); if (p.audio) { this.emit('audio', { waiting: true }); await wait(1200); this.emit('audio', { waiting: false }); } if (p.mute) return { ok: false, why: p.mute }; this.emit('voice', { step: 'connecting' }); await wait(p.voice || 200); this.emit('voice', { step: 'speaking' }); await wait(p.voice || 200); this.log('SAID ' + text); this.st = 'listening'; return { ok: true, spoken: true }; }
  async stop() { this.log('STOP'); clearTimeout(this.t); this.st = 'idle'; return { ok: this.plan().stops !== false }; }
  async tidy(r) { this.log('TIDY ' + JSON.stringify(r)); return { moved: 0 }; } async restore() { this.log('RESTORE'); return { restored: 0 }; } close() { clearInterval(this.t2); }
}
module.exports = { make: () => new Practice() };
