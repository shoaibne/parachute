'use strict';
const path = require('path');
const { EventEmitter } = require('events');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Windows layer. Calls user32 directly, so there is nothing extra to install. Same methods as mac.js. */
class Win extends EventEmitter {
  constructor(opts = {}) {
    super();
    const k = this.k = require('koffi'), u = k.load('user32.dll'), n = k.load('kernel32.dll');
    this.sees = false; this.fileIcon = opts.fileIcon || (async () => ''); this.toPhysical = opts.toPhysical || ((r) => r); this.toDip = opts.toDip || ((r) => r); this.openLink = opts.openLink || (async () => false); this.icons = new Map(); this.kept = []; this.self = process.pid;
    k.struct('RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
    k.struct('POINT', { x: 'int32', y: 'int32' });
    k.struct('WINDOWPLACEMENT', { length: 'uint32', flags: 'uint32', showCmd: 'uint32', min: 'POINT', max: 'POINT', normal: 'RECT' });
    k.struct('KEYBDINPUT', { wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
    k.struct('MOUSEINPUT', { dx: 'int32', dy: 'int32', mouseData: 'uint32', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
    k.union('INPUTU', { mi: 'MOUSEINPUT', ki: 'KEYBDINPUT' });
    this.INPUT = k.struct('INPUT', { type: 'uint32', u: 'INPUTU' });
    k.proto('int __stdcall EnumProc(intptr_t hwnd, intptr_t l)');
    const f = (l, s) => l.func(s);
    this.w = {
      EnumWindows: f(u, 'int __stdcall EnumWindows(EnumProc *cb, intptr_t l)'), IsWindowVisible: f(u, 'int __stdcall IsWindowVisible(intptr_t h)'), IsIconic: f(u, 'int __stdcall IsIconic(intptr_t h)'), IsZoomed: f(u, 'int __stdcall IsZoomed(intptr_t h)'), IsWindow: f(u, 'int __stdcall IsWindow(intptr_t h)'),
      GetWindowTextW: f(u, 'int __stdcall GetWindowTextW(intptr_t h, _Out_ uint16_t *s, int n)'), GetWindowLongW: f(u, 'int32 __stdcall GetWindowLongW(intptr_t h, int i)'), GetWindow: f(u, 'intptr_t __stdcall GetWindow(intptr_t h, uint32 c)'),
      GetWindowThreadProcessId: f(u, 'uint32 __stdcall GetWindowThreadProcessId(intptr_t h, _Out_ uint32 *pid)'), CreateWindowExW: f(u, 'intptr_t __stdcall CreateWindowExW(uint32 x, str16 c, str16 t, uint32 s, int l, int o, int w, int h, intptr_t p, intptr_t m, intptr_t i, intptr_t d)'), DestroyWindow: f(u, 'int __stdcall DestroyWindow(intptr_t h)'), GetForegroundWindow: f(u, 'intptr_t __stdcall GetForegroundWindow()'), SetForegroundWindow: f(u, 'int __stdcall SetForegroundWindow(intptr_t h)'), ShowWindow: f(u, 'int __stdcall ShowWindow(intptr_t h, int c)'),
      AttachThreadInput: f(u, 'int __stdcall AttachThreadInput(uint32 a, uint32 b, int on)'), GetCurrentThreadId: f(n, 'uint32 __stdcall GetCurrentThreadId()'), BringWindowToTop: f(u, 'int __stdcall BringWindowToTop(intptr_t h)'),
      GetWindowRect: f(u, 'int __stdcall GetWindowRect(intptr_t h, _Out_ RECT *r)'), SetWindowPos: f(u, 'int __stdcall SetWindowPos(intptr_t h, intptr_t a, int x, int y, int w, int hh, uint32 f)'),
      GetWindowPlacement: f(u, 'int __stdcall GetWindowPlacement(intptr_t h, _Inout_ WINDOWPLACEMENT *p)'), SetWindowPlacement: f(u, 'int __stdcall SetWindowPlacement(intptr_t h, WINDOWPLACEMENT *p)'),
      SendInput: f(u, 'uint32 __stdcall SendInput(uint32 n, INPUT *p, int size)'),
      OpenProcess: f(n, 'intptr_t __stdcall OpenProcess(uint32 a, int i, uint32 pid)'), CloseHandle: f(n, 'int __stdcall CloseHandle(intptr_t h)'), QueryFullProcessImageNameW: f(n, 'int __stdcall QueryFullProcessImageNameW(intptr_t h, uint32 f, _Out_ uint16_t *s, _Inout_ uint32 *n)')
    };
    try { this.w.Cloaked = k.load('dwmapi.dll').func('int32 __stdcall DwmGetWindowAttribute(intptr_t h, uint32 a, _Out_ uint32 *v, uint32 n)'); } catch {}
    this.timer = setInterval(() => { const h = Number(this.w.GetForegroundWindow()); if (h !== this.last) { this.last = h; const i = this.info(h); if (i && i.pid !== this.self) this.emit('front', i); } }, 500);
  }
  str(buf, n) { return Buffer.from(buf.buffer, buf.byteOffset, n * 2).toString('utf16le'); }
  exe(pid) {
    const h = this.w.OpenProcess(0x1000, 0, pid); if (!Number(h)) return '';
    const b = new Uint16Array(1024), n = [1024], ok = this.w.QueryFullProcessImageNameW(h, 0, b, n); this.w.CloseHandle(h);
    return ok ? this.str(b, n[0]) : '';
  }
  info(h) {
    if (!h) return null;
    const p = [0]; this.w.GetWindowThreadProcessId(h, p); const file = this.exe(p[0]), b = new Uint16Array(512), n = this.w.GetWindowTextW(h, b, 512);
    return { hwnd: h, pid: p[0], exe: file, id: path.win32.basename(file).toLowerCase() || String(p[0]), name: path.win32.basename(file, '.exe'), title: this.str(b, n) };
  }
  windows() { // real, visible, top-level windows, front to back
    const out = [];
    const cb = (hw) => {
      const h = Number(hw);
      if (!this.w.IsWindowVisible(h) || Number(this.w.GetWindow(h, 4))) return 1;
      if (this.w.GetWindowLongW(h, -20) & 0x08000080) return 1; // tool windows and windows that never take focus
      if (this.w.Cloaked) { const v = [0]; if (this.w.Cloaked(h, 14, v, 4) === 0 && v[0]) return 1; }
      const i = this.info(h); if (i && i.title && i.pid !== this.self) out.push(i); return 1;
    };
    this.w.EnumWindows(cb, 0); return out;
  }
  async status() { return { canType: true, needsPermission: false }; }
  async askPermission() { return {}; }
  async apps() {
    const seen = new Map(), fg = this.info(Number(this.w.GetForegroundWindow()));
    this.windows().forEach((x, z) => { if (!seen.has(x.id) && !/^(textinputhost|shellexperiencehost|searchhost)\.exe$/.test(x.id)) seen.set(x.id, { ...x, z, active: !!fg && fg.id === x.id, badge: '' }); });
    const l = [...seen.values()];
    await Promise.all(l.map(async (a) => { if (!this.icons.has(a.exe)) this.icons.set(a.exe, await this.fileIcon(a.exe).catch(() => '')); a.icon = this.icons.get(a.exe); }));
    return l;
  }
  async front() { return this.info(Number(this.w.GetForegroundWindow())) || { id: '' }; }
  async raise(h) { // the switch can land a moment after the call, so look for it rather than trust the answer
    const there = async () => { for (let i = 0; i < 12; i++) { if (Number(this.w.GetForegroundWindow()) === h) return true; await wait(50); } return false; };
    if (this.w.IsIconic(h)) this.w.ShowWindow(h, 9);
    if (Number(this.w.GetForegroundWindow()) === h) return true;
    this.w.SetForegroundWindow(h); if (await there()) return true;
    // Windows only lets the app in front give the front away, so join its input for a moment and ask from there
    const me = this.w.GetCurrentThreadId(), fg = this.w.GetWindowThreadProcessId(Number(this.w.GetForegroundWindow()), [0]);
    if (fg && fg !== me && this.w.AttachThreadInput(me, fg, 1)) { try { this.w.BringWindowToTop(h); this.w.SetForegroundWindow(h); } finally { this.w.AttachThreadInput(me, fg, 0); } if (await there()) return true; }
    this.keys([[0x12, 0], [0x12, 2]]); // a tap of Alt lets a background app hand over the front
    this.w.SetForegroundWindow(h); return there();
  }
  async activate(a) { return { ok: this.w.IsWindow(a.hwnd) ? await this.raise(a.hwnd) : false }; }
  /** On Windows, Skydive is part of the ChatGPT app. So look for its window by name, and only in OpenAI's own programs. */
  isSkydive(x, t) { return !!x && (x.id === t.win.toLowerCase() || (/^(chatgpt|codex|skydive)\.exe$/.test(x.id) && /^skydive\b/i.test(x.title || ''))); }
  find(t) { return this.windowsAll().find((x) => this.isSkydive(x, t)); }
  async open(t) { const x = this.find(t); if (x) return { ok: await this.raise(x.hwnd), how: 'shown' }; return (await this.openLink('codex://skydive')) ? { ok: true, how: 'link' } : { ok: false, why: 'missing' }; }
  beside(t) { const x = this.find(t), r = x && !this.w.IsIconic(x.hwnd) && this.rect(x.hwnd); if (!r) return { running: !!x, shown: false }; return { running: true, shown: true, ...this.toDip({ x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top }) }; }
  /** Says where Skydive's panel is, now and whenever that changes (event "skydive"). */
  async follow(t) { clearInterval(this.fol); let was = JSON.stringify(this.beside(t)); this.fol = setInterval(() => { const n = this.beside(t), j = JSON.stringify(n); if (j !== was) { was = j; this.emit('skydive', n); } }, 1000); return JSON.parse(was); }
  async selection() { return ''; }
  windowsAll() { // Skydive's bar may be a tool window, so look wider here
    const out = []; this.w.EnumWindows((hw) => { const h = Number(hw); if (this.w.IsWindowVisible(h)) { const i = this.info(h); if (i) out.push(i); } return 1; }, 0); return out;
  }
  isFront(t) { return this.isSkydive(this.info(Number(this.w.GetForegroundWindow())), t); }
  async look(t) { const f = this.isFront(t); return { running: f || !!this.find(t), focused: f, shown: f, state: 'unknown' }; } // Windows doesn't show us Skydive's panel
  async show(t) { return this.bring(t); }
  async say() { return { ok: false, why: 'nomic' }; }
  async bring(t) { const x = this.find(t); return { ok: !!x && (await this.raise(x.hwnd)) }; }
  keys(list) { // [virtual key, flags, unicode unit]
    const a = list.map(([vk, fl, u]) => ({ type: 1, u: { ki: { wVk: u === undefined ? vk : 0, wScan: u === undefined ? 0 : u, dwFlags: fl | (u === undefined ? 0 : 4), time: 0, dwExtraInfo: 0 } } }));
    return this.w.SendInput(a.length, a, this.k.sizeof(this.INPUT)) === a.length;
  }
  async hand(t, text, keepFront = false) {
    const was = Number(this.w.GetForegroundWindow());
    if (!this.isFront(t)) return { ok: false, why: 'nobox' };
    for (const ch of text) {
      if (!this.isFront(t)) return { ok: false, why: 'moved' };
      const l = []; for (let i = 0; i < ch.length; i++) l.push([0, 0, ch.charCodeAt(i)], [0, 2, ch.charCodeAt(i)]);
      if (!this.keys(l)) return { ok: false, why: 'blocked' };
      await wait(2);
    }
    await wait(250); if (!this.isFront(t)) return { ok: false, why: 'moved' };
    this.keys([[0x0d, 0], [0x0d, 2]]); if (keepFront && was) { await wait(150); await this.raise(was); } return { ok: true, blind: true };
  }
  /** Esc twice, Skydive's own stop. It works anywhere but its text box. Esc also closes dialogs, so it goes to a one-pixel window of our own, then you are put back where you were. */
  async stop(t) {
    const was = Number(this.w.GetForegroundWindow()), inBox = this.isFront(t), pad = Number(this.w.CreateWindowExW(0x80, 'STATIC', 'Parachute', 0x90000000, 0, 0, 1, 1, 0, 0, 0, 0)), safe = !!pad && (await this.raise(pad));
    if (!safe && inBox) { const o = this.windows().find((x) => !this.isSkydive(x, t)); if (o) await this.raise(o.hwnd); }
    const e = [[0x1b, 0], [0x1b, 2]]; this.keys(e); await wait(140); const ok = this.keys(e); await wait(120);
    if (safe && was && !inBox) await this.raise(was); if (pad) this.w.DestroyWindow(pad); return { ok, blind: true, safe };
  }
  rect(h) { const r = {}; return this.w.GetWindowRect(h, r) ? r : null; }
  async tidy(rect, screen, skip) {
    await this.restore(); const r = this.toPhysical(rect), s = this.toPhysical(screen), seen = new Set(), no = new Set(skip.map((x) => x.toLowerCase()));
    for (const x of this.windows()) {
      if (seen.has(x.id) || no.has(x.id) || this.w.IsIconic(x.hwnd) || skip.some((w) => this.isSkydive(x, { win: w }))) continue; seen.add(x.id); // never Skydive's own panel, which on Windows belongs to ChatGPT
      const b = this.rect(x.hwnd); if (!b) continue; const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
      if (cx < s.x || cx > s.x + s.width || cy < s.y || cy > s.y + s.height) continue;
      const p = { length: 44, flags: 0, showCmd: 0, min: { x: 0, y: 0 }, max: { x: 0, y: 0 }, normal: { left: 0, top: 0, right: 0, bottom: 0 } };
      if (!this.w.GetWindowPlacement(x.hwnd, p)) continue;
      const big = !!this.w.IsZoomed(x.hwnd); if (big) this.w.ShowWindow(x.hwnd, 4);
      this.w.SetWindowPos(x.hwnd, 0, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), 0x14);
      this.kept.push({ h: x.hwnd, from: p, was: b, big, to: this.rect(x.hwnd) });
    }
    return { moved: this.kept.length };
  }
  async restore() {
    let n = 0; for (const x of this.kept) { const now = this.w.IsWindow(x.h) && this.rect(x.h); if (now && x.to && ['left', 'top', 'right', 'bottom'].every((k) => Math.abs(now[k] - x.to[k]) < 3)) { if (x.big) { this.w.SetWindowPlacement(x.h, { ...x.from, length: 44 }); this.w.ShowWindow(x.h, 3); } else this.w.SetWindowPos(x.h, 0, x.was.left, x.was.top, x.was.right - x.was.left, x.was.bottom - x.was.top, 0x14); n++; } }
    this.kept = []; return { restored: n };
  }
  close() { clearInterval(this.timer); clearInterval(this.fol); this.restore(); }
}
module.exports = { Win };
