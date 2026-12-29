// A pretend Skydive for tests of the whole app: the same answers the Mac layer gives, no Accessibility needed. Never shipped.
// The test writes a plan file; what is in it is what "happens".
'use strict';
const { EventEmitter } = require('events'), fs = require('fs'), { BrowserWindow, screen } = require('electron');
class Practice extends EventEmitter {
  constructor() {
    super(); this.sees = true; this.was = ''; this.n = { heard: 0, click: 0 }; this.plan = () => { try { return JSON.parse(fs.readFileSync(process.env.PRACTICE_PLAN, 'utf8')); } catch { return this.last || {}; } };
    const real = screen.getCursorScreenPoint(); screen.getCursorScreenPoint = () => this.last?.pointer || real; let shown = ''; // the test says where the pointer is, so it never depends on yours
    this.t = setInterval(() => { const all = BrowserWindow.getAllWindows().map((w) => [w.webContents.getURL().split('/').pop().replace('.html', ''), w]), v = all.map(([n, w]) => `${n}:${w.isVisible() ? 'shown' : 'hidden'}`).sort().join(' '); if (v !== shown) this.log('WINDOWS ' + (shown = v));
      const g = all.find(([n]) => n === 'glide')?.[1], q = this.last || {}; if (g && q.opacity !== undefined && Math.abs(g.getOpacity() - q.opacity) > 0.01) g.setOpacity(q.opacity); if (g && q.catches !== this.caught) { this.caught = q.catches; g.setIgnoreMouseEvents(!q.catches); }
      if (q.key && q.key !== this.pressed) { this.pressed = q.key; all.find(([n]) => n === 'learn')?.[1].webContents.sendInputEvent({ type: 'keyDown', keyCode: q.key.split(' ')[0] }); }
      const p = (this.last = this.plan()), w = this.where(p), j = JSON.stringify(w); if (j !== this.was) { this.was = j; this.emit('skydive', w); } if (p.heard && p.heard.n > this.n.heard) { this.n.heard = p.heard.n; this.emit('heard', { text: p.heard.text, final: true }); } if (p.click && p.click.n > this.n.click) { this.n.click = p.click.n; this.emit('click', p.click); } }, 60);
  }
  log(s) { fs.appendFileSync(process.env.PRACTICE_LOG, s + '\n'); }
  where(p = this.plan()) { const s = p.state || 'closed', on = !['closed', 'hidden'].includes(s); return { running: s !== 'closed', shown: on, ...(on ? { x: 466, y: 2, width: 509, height: 116 } : {}) }; }
  async follow() { return this.where(); }
  camera() { return this.plan().camera || 'granted'; }
  async status() { const p = this.plan(); return { canType: p.trusted !== false, strip: p.strip ?? 'left' }; } async askPermission() { this.log('ASKED'); }
  async apps() { const p = this.plan(), dir = process.env.PRACTICE_ICONS, icon = (n) => (dir && fs.existsSync(`${dir}/${n}.png`) ? 'data:image/png;base64,' + fs.readFileSync(`${dir}/${n}.png`).toString('base64') : ''); return (p.apps || ['Calculator', 'Mail', 'Numbers', 'Calendar', 'Notes']).map((name, z) => ({ id: name.toLowerCase(), name, z, pid: z + 1, icon: icon(name), badge: name === 'Mail' ? '3' : '' })); }
  async front() { const p = this.plan(), n = p.front || 'Calculator'; return { id: n.toLowerCase(), name: n, title: p.title || n }; }
  async open() { this.log('OPEN'); return { ok: true }; }
  async look() { const p = this.plan(), s = p.state || 'closed', w = this.where(p); return { running: w.running, shown: w.shown, state: s, busy: false, moving: !!p.moving, asks: p.asks || '', note: p.note || '', askedN: p.asked?.n || 0, asked: p.asked?.text || '' }; }
  async inputs(_t, on) { this.log('INPUTS ' + on); return { ok: true }; }
  async hear(on) { this.log('HEAR ' + on); const p = this.plan(); return p.deaf ? { ok: false, why: p.deaf } : { ok: true }; }
  async hand(_t, text) { const p = this.plan(); if (p.fail) { this.log('FAIL ' + p.fail); return { ok: false, why: p.fail }; } this.log('TYPED ' + text); return { ok: true }; }
  async stop() { this.log('STOP'); return { ok: this.plan().stops !== false }; }
  close() { clearInterval(this.t); this.log('CLOSED'); }
}
module.exports = { make: () => new Practice() };
