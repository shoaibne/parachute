'use strict';
const { spawn, execFile } = require('child_process');
const readline = require('readline');
const { EventEmitter } = require('events');

/** Talks to the Swift helper. Every call resolves; a dead helper answers {} and is restarted. */
class Mac extends EventEmitter {
  constructor(helperPath) { super(); this.sees = true; this.path = helperPath; this.n = 0; this.waiting = new Map(); this.closed = false; this.fails = 0; this.start(); }
  start() {
    const p = this.proc = spawn(this.path, [], { stdio: ['pipe', 'pipe', 'ignore'] });
    p.on('error', () => {}); p.stdin.on('error', () => {});
    readline.createInterface({ input: p.stdout }).on('line', (l) => {
      let m; try { m = JSON.parse(l); } catch { return; }
      if (m.event) return void this.emit(m.event, m);
      const w = this.waiting.get(m.id_); if (w) { this.waiting.delete(m.id_); this.fails = 0; w(m); }
    });
    p.on('exit', () => { for (const w of this.waiting.values()) w({}); this.waiting.clear(); if (!this.closed && this.fails++ < 5) setTimeout(() => { if (this.closed) return; this.start(); if (this.following) this.follow({ mac: this.following }); }, 400 * this.fails); });
  }
  call(cmd, args = {}, ms = 15000) {
    return new Promise((res) => {
      const id_ = ++this.n, t = setTimeout(() => { this.waiting.delete(id_); res({}); }, ms);
      this.waiting.set(id_, (m) => { clearTimeout(t); res(m); });
      try { this.proc.stdin.write(JSON.stringify({ ...args, cmd, id_ }) + '\n'); } catch { clearTimeout(t); this.waiting.delete(id_); res({}); }
    });
  }
  async status() { const s = await this.call('status'); return { canType: !!s.trusted, strip: s.strip || '' }; }
  async askPermission() { return this.call('askTrust'); }
  async apps() {
    const { apps = [] } = await this.call('apps');
    await Promise.all(apps.filter((a) => a.z < 999 || a.active).slice(0, 8).map(async (a) => { a.badge = await this.badge(a.pid); }));
    return apps.map((a) => ({ ...a, icon: a.icon ? 'data:image/png;base64,' + a.icon : '' }));
  }
  badge(pid) { // the red number on the app's Dock icon
    return new Promise((r) => execFile('/usr/bin/lsappinfo', ['info', '-only', 'StatusLabel', '-app', String(pid)], { timeout: 1500 }, (e, out) => { const m = !e && /"label"="([^"]*)"/.exec(out); r(m ? m[1].slice(0, 6) : ''); }));
  }
  front() { return this.call('front'); }
  activate(a) { return this.call('activate', { pid: a.pid }); }
  look(t) { return this.call('look', { bundle: t.mac }); }
  open(t) { return this.call('open', { bundle: t.mac }, 20000); }
  /** Says where Skydive's panel is, now and whenever that changes (event "skydive"). */
  follow(t) { this.following = t.mac; return this.call('follow', { bundle: t.mac }); }
  /** Notices your own clicks (event "click"), and whether Skydive is moving the pointer. It never holds anything back. */
  inputs(t, on) { return this.call('inputs', { bundle: t.mac, on }); }
  /** Hears what you tell Skydive (event "heard"), worked out on this Mac. */
  hear(on) { return this.call('hear', { on }, 30000); }
  hand(t, text, mid = false) { return this.call('hand', { bundle: t.mac, text, mid }, 45000); }
  stop(t) { return this.call('stop', { bundle: t.mac }, 20000); }
  close() { this.closed = true; try { this.proc.stdin.end(); } catch {} }
}
module.exports = { Mac };
