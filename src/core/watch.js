'use strict';
/**
 * Works out what Skydive is busy with, from the little that can be seen: its own panel, the words you gave it, which app is in front.
 * Progress is an estimate and is only ever called "about". Skydive has no way to report it.
 */
const { split, starts } = require('./steps');
const clean = (s, n = 400) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const LIVE = ['listening', 'starting', 'working'];
/** Words in a request, and the kind of app they usually mean. */
const KIND = [[/\b(?:e-?mails?|mails?|inbox|repl(?:y|ies))\b/i, /mail|outlook|gmail|spark|superhuman/i], [/\b(?:spread)?sheets?\b|\bexcel\b|\bnumbers\b|\bcsv\b|\bbudget\b/i, /numbers|excel|sheets/i], [/\bcalendar\b|\bmeetings?\b|\bevents?\b|\binvites?\b|\bcalls?\b/i, /calendar|outlook|fantastical/i], [/\bnotes?\b/i, /notes|notion|obsidian|bear|onenote/i], [/\bslides?\b|\bdeck\b|\bpresentation\b|\bkeynote\b/i, /keynote|powerpoint|slides/i], [/\bdocs?\b|\bdocuments?\b|\bletter\b|\bpages\b|\bword\b/i, /pages|word|docs|textedit/i], [/\bcalculat\w*|\bwork out\b/i, /calculator/i], [/\bsongs?\b|\bmusic\b|\bplaylist\b/i, /music|spotify/i], [/\bmessages?\b|\bwhatsapp\b|\bslack\b/i, /messages|whatsapp|telegram|slack|teams|discord/i], [/\bsearch\b|\bwebsite\b|\bweb\b|\bbrowser\b|\bgoogle\b|\blook up\b|\bbook\b/i, /safari|chrome|firefox|edge|arc|brave/i], [/\bfiles?\b|\bfolders?\b|\bfinder\b|\bdesktop\b|\bdownloads\b/i, /finder|explorer/i], [/\bphotos?\b|\bpictures?\b|\bimages?\b/i, /photos|preview|photoshop/i], [/\breminders?\b|\bto-?dos?\b/i, /reminders|to do|todoist|things/i]];
/** Does this part of the request belong in this app? By its name, or by the kind of thing it talks about. */
function belongs(part, app) {
  const name = clean(app.name, 60); if (!name) return false; if (new RegExp(`(?:^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^\\p{L}])`, 'iu').test(part)) return true;
  const where = `${name} ${clean(app.title, 160)}`; return KIND.some(([says, is]) => says.test(part) && is.test(where));
}
/** Something said aloud counts as a request if it asks for a job. "Yes", "thanks" and Skydive's own replies don't. */
const isRequest = (t) => t.split(' ').length >= 3 && starts(t) && !/^(?:i|i['’](?:ve|m|ll|d)|it|it['’]s|that|there|we|he|she|they|you|your|done|okay|ok|yes|no|would|should|do you|shall)\b/i.test(t);

class Watch {
  constructor({ now = Date.now, pace = 40000 } = {}) { this.now = now; this.pace = clamp(+pace || 40000, 8000, 600000); this.state = 'closed'; this.shown = false; this.asks = ''; this.note = ''; this.moved = 0; this.offAt = 0; this.n = null; this.said = null; this.job = null; this.app = { name: '', title: '' }; }
  get on() { return LIVE.includes(this.state) || (this.state === 'unknown' && this.shown); } // Windows can't see more than that it is there
  /** Skydive is doing something, not only listening. */
  get busy() { return this.state === 'working' || (this.state === 'listening' && this.now() - this.moved < 5000); }
  /** One look at Skydive's panel. */
  see(l) {
    const t = this.now(), was = this.on; this.state = l.running === false ? 'closed' : l.state || 'hidden'; this.shown = !!l.shown; this.asks = clean(l.asks, 60); this.note = clean(l.note, 110); if (l.moving || l.busy) this.moved = t;
    if (this.n !== null && l.askedN > this.n) this.ask(l.asked, true); if (Number.isFinite(l.askedN)) this.n = l.askedN;
    if (was && !this.on) this.offAt = t; const j = this.job;
    if (this.busy && (!j || j.end)) this.begin(); else if (j && !j.end) { j.quiet = this.busy ? 0 : j.quiet || t; if (!this.on || (j.quiet && t - j.quiet > 9000)) this.finish(''); } this.move();
  }
  /** You asked Skydive for something. typed: it was in Skydive's own box, so it certainly is a request. */
  ask(text, typed = false) {
    const t = clean(text, 2000); if (!t || (!typed && !isRequest(t))) return false; this.said = { text: t, at: this.now() };
    if (this.busy && (!this.job || this.job.end || !this.job.text || (!typed && this.now() - this.job.at > 1500))) this.begin(); return true;
  }
  begin() {
    const t = this.now(), said = this.said && t - this.said.at < 15000 ? this.said.text : ''; this.said = null; if (this.job && !this.job.end && !said) return;
    this.job = { text: said, parts: said ? split(said).slice(0, 12) : [], k: 0, at: t, partAt: t, pct: 0, quiet: 0, end: 0, how: '' }; if (!this.job.parts.length) this.job.parts = [said]; this.move();
  }
  /** The app in front changed, or its window's name did. */
  front(a) { this.app = { name: a.name || '', title: a.title || '' }; this.move(); }
  move() {
    const j = this.job; if (!j || j.end) return; const t = this.now(), n = j.parts.length;
    if (this.busy) for (let i = j.k + 1; i < n; i++) if (belongs(j.parts[i], this.app) && !belongs(j.parts[j.k], this.app)) { j.k = i; j.partAt = t; break; } // it has gone on to the app a later part is about
    j.pct = Math.max(j.pct, Math.min(0.95, (j.k + 1 - Math.exp(-(t - j.partAt) / this.pace)) / n));
  }
  /** how: 'you' when you stopped it. Only work that ran its course teaches how long a part takes. */
  finish(how) { const j = this.job; if (!j || j.end) return; j.end = this.now(); j.how = how; const each = ((j.quiet || j.end) - j.at) / j.parts.length; if (!how && each > 4000) this.pace = clamp(this.pace * 0.7 + each * 0.3, 8000, 600000); }
  stopped() { this.finish('you'); }
  /** The moment the corners still make sense after Skydive has stopped: to undo what it just did. */
  get after() { return !this.on && this.offAt > 0 && this.now() - this.offAt < 20000 && ['idle', 'hidden', 'waiting'].includes(this.state); }
  view() {
    const j = this.job, t = this.now(), show = j && (!j.end || t - j.end < 9000); if (this.asks && !this.on) return { text: 'Skydive needs you', more: `It’s waiting for “${this.asks}”`, pct: j ? j.pct : 0, state: 'asks' }; if (!show) return null;
    const about = `About ${Math.max(5, Math.round(j.pct * 20) * 5)}%`; return { text: j.text || 'Skydive is working', more: j.end ? (j.how === 'you' ? 'Stopped' : 'Skydive has stopped') : j.text ? about : '', pct: j.pct, state: j.end ? 'ended' : 'busy', part: j.text && j.parts.length > 1 ? j.parts[j.k] : '' };
  }
}
module.exports = { Watch, belongs, isRequest };
