'use strict';
const crypto = require('crypto');
const { split } = require('./steps'), { readReport } = require('./handover');
const LIMIT = 100, LONGEST = 2000, clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

/** The list and where we are in it. No Electron here, so it can be tested on its own.
 *  phase: plan → handing → working → next → handing → … → landed
 *    ask      Skydive typed a question in Parachute's box, or said it is blocked
 *    check    Skydive stopped without saying why. It may be done or it may be asking something, so you decide
 *    next     Skydive reported the step done; the next one goes over in a moment unless you hold it
 *    stuck    a step could not be handed over
 *    stopped  paused by you */
class Runner {
  constructor({ deliver, onChange = () => {}, now = Date.now, saved = {}, goesOn = () => true, later = (f, ms) => { const t = setTimeout(f, ms); return () => clearTimeout(t); }, gap = 3500 }) {
    Object.assign(this, { deliver, onChange, now, goesOn, later, gap }); this.token = 0; this.cancel = null;
    const ok = (t) => t && typeof t.text === 'string' && t.text.trim();
    this.tasks = (Array.isArray(saved.tasks) ? saved.tasks : []).filter(ok).slice(0, LIMIT).map((t) => ({ id: String(t.id || crypto.randomUUID()), text: t.text.slice(0, LONGEST), status: ['todo', 'now', 'done', 'skipped'].includes(t.status) ? t.status : 'todo', ms: Number(t.ms) || 0, result: typeof t.result === 'string' ? t.result.slice(0, 600) : '', ...(typeof t.whole === 'string' ? { whole: t.whole.slice(0, 20000), group: String(t.group || '') } : {}) }));
    let seen = false; for (const t of this.tasks) if (t.status === 'now') { if (seen) t.status = 'todo'; seen = true; }
    // Nothing restarts by itself after a relaunch: a run that was under way comes back stopped.
    this.phase = seen || (saved.phase === 'next' && this.next()) ? 'stopped' : saved.phase === 'landed' && this.tasks.length && !this.next() ? 'landed' : 'plan';
    this.why = ''; this.since = null; this.message = ''; this.live = ''; this.reset();
  }
  reset() { this.started = false; this.quiet = 0; this.sentAt = 0; this.held = false; this.hurry = false; this.spoke = false; this.question = ''; this.asks = ''; this.says = ''; this.fixed = false; this.instead = ''; this.missed = 0; this.rested = false; }
  current() { return this.tasks.find((t) => t.status === 'now'); }
  next() { return this.tasks.find((t) => t.status === 'todo'); }
  get running() { return ['handing', 'working', 'ask', 'check', 'next', 'stuck'].includes(this.phase); }
  state() { const c = this.current(); return { phase: this.phase, why: this.why, tasks: this.tasks.map(({ whole, ...t }) => ({ ...t })), currentId: c ? c.id : '', elapsed: this.spent(c), message: this.message, live: this.live, started: this.started, question: this.question, asks: this.asks, says: this.says, fixed: this.fixed, instead: this.instead, gap: this.gap, at: this.now(), running: this.running }; }
  spent(t) { return t ? t.ms + (this.since !== null ? this.now() - this.since : 0) : 0; }
  save() { return { phase: this.phase, tasks: this.tasks.map((t) => (t.status === 'now' ? { ...t, ms: this.spent(t) } : t)) }; }
  changed() { this.onChange(this.state()); }
  pause() { const c = this.current(); if (c) c.ms = this.spent(c); this.since = null; }
  halt() { this.token++; this.cancel?.(); this.cancel = null; }

  /** Takes a line, a list or a long messy paragraph, and adds it as steps. */
  add(text) {
    const whole = String(text || '').slice(0, 20000), steps = split(whole), group = steps.length > 1 ? crypto.randomUUID() : ''; let n = 0;
    for (const s of steps) { const t = clean(s, LONGEST); if (!t) continue; if (this.tasks.length >= LIMIT) break; this.tasks.push({ id: crypto.randomUUID(), text: t, status: 'todo', ms: 0, result: '', ...(group ? { whole, group } : {}) }); n++; }
    if (n && this.phase === 'landed') { this.tasks = this.tasks.filter((t) => t.status === 'todo'); this.phase = 'plan'; }
    if (n) this.changed(); return n;
  }
  /** The split was wrong: put the steps that came from one message back together, word for word. */
  join(group) {
    const mine = this.tasks.filter((t) => t.group && t.group === group); if (mine.length < 2 || mine.some((t) => t.status !== 'todo')) return false;
    const i = this.tasks.indexOf(mine[0]); this.tasks = this.tasks.filter((t) => !mine.includes(t) || t === mine[0]); this.tasks[i] = { id: mine[0].id, text: clean(mine[0].whole.replace(/\s+/g, ' '), LONGEST), status: 'todo', ms: 0, result: '' }; this.changed(); return true;
  }
  edit(id, text) { const t = this.tasks.find((x) => x.id === id && x.status === 'todo'), v = clean(text, LONGEST); if (!t || !v) return false; t.text = v; delete t.whole; delete t.group; this.changed(); return true; }
  remove(id) { const i = this.tasks.findIndex((t) => t.id === id && t.status !== 'now'); if (i < 0) return false; this.tasks.splice(i, 1); if (!this.tasks.length) this.phase = 'plan'; this.changed(); return true; }
  move(id, to) {
    const i = this.tasks.findIndex((t) => t.id === id && t.status === 'todo'); if (i < 0) return false;
    const [t] = this.tasks.splice(i, 1), first = this.tasks.findIndex((x) => x.status === 'todo');
    this.tasks.splice(Math.max(first < 0 ? this.tasks.length : first, Math.min(this.tasks.length, Number(to) || 0)), 0, t); this.changed(); return true;
  }
  async start() { if (this.running || this.phase === 'stopped') return; await this.advance(); }
  async advance() {
    this.cancel?.(); this.cancel = null; const t = this.next(); this.since = null;
    if (!t) { this.phase = this.tasks.length ? 'landed' : 'plan'; this.why = ''; this.reset(); this.changed(); return; }
    t.status = 'now'; await this.handOver(t, false);
  }
  async handOver(t, again, how) {
    const mine = ++this.token; this.phase = 'handing'; this.why = ''; this.live = ''; this.reset(); this.since = null; this.changed();
    let r; try { r = await this.deliver(t.text, { again, how, alive: () => mine === this.token, hurry: () => this.hurry, onWait: (w) => { if (mine === this.token) { this.why = w || ''; this.changed(); } }, onText: (x) => { if (mine === this.token) { this.message = x; this.changed(); } } }); } catch { r = { ok: false, why: 'error' }; }
    if (mine !== this.token) return; // stopped or finished while it was being handed over
    if (r && r.ok) { this.toWorking(r.blind ? 'blind' : r.spoken ? 'spoken' : '', r); return; }
    this.phase = 'stuck'; this.why = (r && r.why) || 'error'; this.asks = (r && r.asks) || ''; this.changed();
  }
  toWorking(why = '', { fixed = false, instead = '' } = {}) { this.reset(); this.fixed = !!fixed; this.instead = instead || ''; this.spoke = why === 'spoken'; this.phase = 'working'; this.why = why; this.sentAt = this.since = this.now(); this.changed(); }
  toCheck(why, asks = '') { this.pause(); this.quiet = 0; this.rested = why !== 'reported'; this.phase = 'check'; this.why = why; this.asks = asks; this.changed(); }
  /** What Skydive's own panel shows right now. */
  seen(l) {
    if (!l || !this.current()) return; const before = this.live + this.says; this.live = l.state; this.says = l.state === 'working' && l.note ? l.note : '';
    if (this.phase === 'working' && this.why !== 'blind') {
      if (l.state === 'working') { this.quiet = 0; if (!this.started) { this.started = true; this.changed(); return; } }
      else if (['listening', 'starting'].includes(l.state)) this.quiet = 0; // its mic is on, so its panel can't tell us if it is busy
      else if (++this.quiet >= 4) { if (l.state === 'closed') return this.toCheck('closed'); if (l.asks) return this.toCheck('waiting', l.asks); if (this.started) return this.toCheck(''); if (this.now() - this.sentAt > 20000) return this.toCheck('nostart'); }
    } else if (['check', 'ask'].includes(this.phase)) { // it is still busy for a moment after typing a question. Only once it has rested does working again mean that you answered it
      if (l.state !== 'working') this.rested = true; else if (this.rested) { this.phase = 'working'; this.why = ''; this.question = this.asks = ''; this.started = true; this.quiet = 0; this.rested = false; this.since = this.now(); this.changed(); return; }
    }
    else if (this.phase === 'stuck') {
      if (l.has) this.held = true; else if (this.held) { this.toWorking(''); if (l.state === 'working') { this.started = true; this.changed(); } return; } // you pressed Return in Skydive yourself
      if (['closed', 'hidden', 'setup', 'waiting', 'missing'].includes(this.why) && l.shown && l.state === 'idle') { if (++this.missed >= 2) { this.again(); return; } } else this.missed = 0; // you opened Skydive, or pressed its button: carry on without being asked
    }
    if (before !== this.live + this.says) this.changed();
  }
  /** Skydive typed this in Parachute's box. It is what Skydive says, so it is shown as that. */
  async report(text) {
    const r = readReport(text), c = this.current(); if (!r || !c || !['working', 'check', 'ask'].includes(this.phase)) return false;
    if (r.kind !== 'done') { this.pause(); this.rested = false; this.phase = 'ask'; this.why = r.kind === 'blocked' ? 'blocked' : ''; this.question = r.text; this.changed(); return r.kind; }
    if (this.phase === 'working' && this.now() - this.sentAt < 1500) return false; // too soon to be about this step: it belongs to the last one
    c.result = r.text; if (!this.goesOn()) { this.toCheck('reported'); return 'done'; }
    this.pause(); this.token++; c.status = 'done'; await this.after(); return 'done';
  }
  /** A step is finished. A breath, so you can hold it, then the next one. */
  async after() {
    if (!this.next()) return this.advance();
    this.since = null; this.reset(); this.phase = 'next'; this.why = ''; this.message = ''; this.changed();
    const mine = ++this.token; this.cancel = this.later(() => { if (mine === this.token && this.phase === 'next') this.advance(); }, this.gap);
  }
  goNow() { if (this.phase !== 'next') return false; this.halt(); this.advance(); return true; }
  async again(how) { const c = this.current(); if (this.phase !== 'stuck' || !c) return false; await this.handOver(c, false, how); return true; }
  /** `id` must be the step on screen, so a double click (yours or Skydive's) can't finish the next one too. */
  async finish(id, status) {
    const c = this.current(); if (!c || c.id !== id || !['handing', 'working', 'ask', 'check', 'stuck', 'stopped'].includes(this.phase)) return false;
    this.pause(); this.halt(); c.status = status; await this.advance(); return true;
  }
  done(id) { return this.finish(id, 'done'); }
  skip(id) { return this.finish(id, 'skipped'); }
  stop() { if (!this.running) return false; this.halt(); this.pause(); this.phase = 'stopped'; this.why = ''; this.question = this.asks = ''; this.changed(); return true; }
  async carryOn() { if (this.phase !== 'stopped') return false; const c = this.current(); if (c) await this.handOver(c, true); else await this.advance(); return true; }
  sendNow() { if (this.phase !== 'handing' || this.why !== 'busy') return false; this.hurry = true; this.why = ''; this.changed(); return true; }
  /** The Mac is asking you about audio recording, and nothing can be spoken until you answer. */
  asking(on) { if (this.phase !== 'handing' || (!on && this.why !== 'audio')) return; this.why = on ? 'audio' : ''; this.changed(); }
  /** How far speaking a step has got: connecting, then speaking. */
  voice(step) { if (this.phase === 'handing') { this.why = step; this.changed(); } }
  sent() { if (this.phase !== 'stuck') return false; this.toWorking('blind'); return true; }
  back() { this.halt(); this.pause(); const c = this.current(); if (c) c.status = 'todo'; this.phase = 'plan'; this.why = ''; this.changed(); return true; }
  /** The same list, once more. */
  repeat() { if (this.phase !== 'landed') return false; this.halt(); for (const t of this.tasks) Object.assign(t, { status: 'todo', ms: 0, result: '' }); this.phase = 'plan'; this.changed(); return true; }
  clear() { this.halt(); this.tasks = []; this.since = null; this.phase = 'plan'; this.why = ''; this.reset(); this.changed(); return true; }
}
module.exports = { Runner };
