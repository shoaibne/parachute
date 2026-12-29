'use strict';
const { app, BrowserWindow, Menu, Tray, clipboard, globalShortcut, ipcMain, nativeImage, protocol, screen, session, shell, systemPreferences } = require('electron');
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const { Runner } = require('./core/runner'), { Store } = require('./core/store'), { words, say, handOver } = require('./core/handover');
const MAC = process.platform === 'darwin', UI = path.join(__dirname, 'ui'), DEV = !app.isPackaged, QUIET = DEV && !!process.env.PARACHUTE_QUIET; // QUIET: tests that stay out of your way
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const WIDE = 440, BAR = 46, FAN = 286, CLEAR = 74, // CLEAR: the corners stay free
  AGENT = 'com.neuremalabs.parachute.companion.plist', WITH = process.argv.includes('--with-skydive') || process.argv.includes('--hidden');

app.setName('Parachute'); app.enableSandbox();
// Errors go to a small file on this computer, so a problem can be looked into. Your steps are never written there.
function trouble(where, e) { try { const f = path.join(app.getPath('userData'), 'errors.log'); fs.mkdirSync(path.dirname(f), { recursive: true }); if (fs.existsSync(f) && fs.statSync(f).size > 200000) fs.renameSync(f, f + '.old'); fs.appendFileSync(f, `${new Date().toISOString()} ${app.getVersion()} ${process.platform} ${where}: ${(e && e.stack) || e}\n`); } catch {} }
process.on('uncaughtException', (e) => trouble('uncaught', e)); process.on('unhandledRejection', (e) => trouble('unhandled', e));
app.on('child-process-gone', (_e, d) => trouble('process', `${d.type} ${d.reason} ${d.exitCode}`));
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (MAC) app.dock?.hide(); else app.setAppUserModelId('com.neuremalabs.parachute');

let store, runner, native, panel, glide, tray, quitting = false, view = 'rest', canType = false, apps = [], front = {}, slots = [], openSince = 0, tidied = false, shortcutOK = false, noteN = 0, busy = '', asked = false, cleared = false;
let sky = { running: false, shown: false }, spot = null, room = WIDE; const sizes = { rest: { w: 190, h: BAR } };
const conf = () => store.data.settings, target = () => store.data.target, resource = (n) => app.isPackaged ? path.join(process.resourcesPath, n) : path.join(__dirname, '..', n);

/* ---------- what the pages see ---------- */
const did = new Map(); let spent = new Map(); // which app each step mostly happened in, and what came of it
function snapshot() {
  const c = conf(), now = Date.now();
  return { ...runner.state(), view, mac: MAC, canType, asked, sees: native.sees, busy, sky: { running: sky.running, shown: sky.shown }, canSpeak: MAC && parseInt(process.getSystemVersion(), 10) >= 26, installed: installed(), tall: panel && !panel.isDestroyed() ? ((q) => q.a.y + q.a.height - q.y - 12)(anchor()) : 700,
    settings: { shortcut: c.shortcut, how: c.how, careful: c.careful, flow: c.flow, tidy: c.tidy, eyes: c.eyes, hands: c.hands, withSkydive: c.withSkydive }, shortcutOK, eyes: store.data.eyes, finger: store.data.finger,
    apps: slots.filter(Boolean).map((a) => { const d = did.get(a.id); return { id: a.id, name: a.name, icon: a.icon, badge: a.badge, slot: a.slot, active: a.id === front.id, title: a.id === front.id ? front.title || '' : '', did: d?.text || '', fresh: !!d && now - d.at < 9000 }; }), version: app.getVersion() };
}
function push() { const s = snapshot(); for (const w of [panel, glide]) if (w && !w.isDestroyed()) w.webContents.send('state', s); }
/** A few words of feedback, shown at the corner they belong to, or in the pill. */
function note(name, text, tone = '') { const n = { name, text, tone, n: ++noteN }; for (const w of [panel, glide]) if (w && !w.isDestroyed()) w.webContents.send('note', n); }

/* ---------- windows ---------- */
const web = { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false, devTools: DEV };
function make(page, opts) {
  const w = new BrowserWindow({ show: false, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true, title: 'Parachute', ...(MAC ? { type: 'panel' } : {}), webPreferences: web, ...opts });
  w.setAlwaysOnTop(true, 'floating'); if (MAC) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); if (QUIET) { w.setOpacity(0); w.setIgnoreMouseEvents(true); }
  w.on('close', (e) => { if (!quitting) { e.preventDefault(); w.hide(); } });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.on('render-process-gone', (_e, d) => { trouble('page', d.reason); if (!quitting && !w.isDestroyed()) w.webContents.reload(); });
  w.loadURL('app://parachute/' + page); return w;
}
const under = (p) => p && p.shown && Number.isFinite(p.x) ? screen.getDisplayMatching({ x: Math.round(p.x), y: Math.round(p.y), width: Math.round(p.width), height: Math.round(p.height) }) : null;
const display = () => under(sky) || under(spot) || screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
/** Beside Skydive's own panel, level with it: to its right, or to its left when there is no room. Without Skydive, where it would be. */
function anchor() {
  const d = display(), a = d.workArea, b = d.bounds, on = [sky, spot].find((p) => p && p.shown && under(p)?.id === d.id), s = on || { x: b.x + (b.width - 509) / 2, y: b.y + 2, width: 509 };
  const right = a.x + a.width - CLEAR - (s.x + s.width + 8), left = s.x - 8 - (a.x + CLEAR), toRight = right >= 340 || right >= left; room = Math.min(WIDE, Math.max(340, toRight ? right : left), a.width - 20);
  return { a, at: (w) => Math.round(Math.max(a.x + CLEAR, Math.min(a.x + a.width - CLEAR - w, toRight ? s.x + s.width + 8 : s.x - 8 - w))), y: Math.round(Math.min(Math.max(a.y + 6, s.y + 34), a.y + a.height - 200)) };
}
let moving = null;
function place(smooth) {
  if (!panel || panel.isDestroyed()) return; clearInterval(moving); const { a, at, y } = anchor(), size = sizes[view] || { w: room, h: BAR }, w = view === 'rest' ? Math.min(Math.round(size.w), room) : room, h = Math.min(Math.max(36, Math.round(size.h)), a.y + a.height - y - 12), was = panel.getBounds(), to = { x: at(w), y, width: Math.round(w), height: h };
  const set = (hh) => { panel.setBounds({ ...to, height: Math.round(hh) }); };
  if (!smooth || QUIET || !panel.isVisible() || Math.abs(was.height - h) < 6 || was.width !== to.width) { set(h); if (MAC) panel.invalidateShadow(); return; }
  let i = 0; const n = 8; moving = setInterval(() => { i++; const e = 1 - (1 - i / n) ** 3; set(was.height + (h - was.height) * e); if (i >= n) { clearInterval(moving); if (MAC) panel.invalidateShadow(); } }, 16);
}
const going = () => runner.running || runner.phase === 'stopped', auto = () => (going() ? 'run' : runner.phase === 'landed' ? 'landed' : 'rest');
function setView(v) { if (v !== view) { view = v; place(); } }
function layGlide() { const b = display().workArea, was = glide.getBounds(); if (['x', 'y', 'width', 'height'].some((k) => was[k] !== b[k])) glide.setBounds(b); }
function showGlide(on) { if (on && !glide.isVisible()) { layGlide(); glide.showInactive(); refreshApps(); } else if (!on && glide.isVisible()) glide.hide(); }
/** You asked for it: open, ready for typing. While Skydive works it never takes the keyboard. */
function open(text) {
  const v = going() ? 'run' : runner.phase === 'landed' ? 'landed' : 'plan'; setView(v); layGlide(); push(); place(); openSince = Date.now();
  if (v === 'run' || QUIET) panel.showInactive(); else { panel.show(); panel.focus(); } showGlide(true); if (text) panel.webContents.send('note', { fill: text });
}
/** Back to how it is when you leave it alone: a small word beside Skydive, or nothing. */
function settle() {
  const v = auto(); setView(v); if (v === 'rest' && !sky.shown) { panel.hide(); showGlide(false); } else if (!panel.isVisible()) panel.showInactive(); push();
}
function close() { if (going()) return settle(); if (runner.phase === 'landed') runner.clear(); settle(); }
async function toggle() {
  if (panel.isVisible() && ['plan', 'landed', 'settings'].includes(view)) return close();
  let t = ''; if (!going()) t = String((await Promise.race([native.selection(), new Promise((r) => setTimeout(r, 500, ''))]).catch(() => '')) || '').trim(); // what you had selected becomes the list
  open(t.length >= 12 && /\s/.test(t) ? t : '');
}
let goodbye;
/** Skydive's panel moved, appeared or went away. Parachute goes along. */
function onSkydive(s) {
  const was = sky; sky = { running: !!s.running, shown: !!s.shown, x: s.x, y: s.y, width: s.width, height: s.height }; if (sky.shown) spot = sky; clearTimeout(goodbye);
  if (sky.shown && !was.shown) { if (!panel.isVisible()) { setView(auto()); place(); panel.showInactive(); } showGlide(true); }
  else if (!sky.shown && was.shown && view === 'rest') { panel.hide(); showGlide(false); }
  if (sky.shown) { layGlide(); place(); } if (was.running !== sky.running || was.shown !== sky.shown) push();
  // Opened with Skydive, closed with Skydive. Not while there is anything on your list or on screen.
  if (MAC && was.running && !sky.running && installed() && conf().withSkydive) goodbye = setTimeout(() => { if (!sky.running && !runner.tasks.length && !panel.isVisible()) app.quit(); }, 15000);
}

/* ---------- opening with Skydive ---------- */
const installed = () => app.isPackaged && (!MAC || /^(?:\/Users\/[^/]+)?\/Applications\//.test(app.getPath('exe')));
/** macOS keeps a tiny watcher running (see `watch` in native-mac/main.swift). Windows starts Parachute, hidden, when you sign in. */
async function companion() {
  if (!installed()) return; const on = conf().withSkydive;
  try {
    if (!MAC) return app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] });
    const o = { type: 'agentService', serviceName: AGENT }, mark = app.getVersion() + ' ' + Math.round(fs.statSync(app.getPath('exe')).mtimeMs), is = () => app.getLoginItemSettings(o).status;
    if (app.getLoginItemSettings().openAtLogin) app.setLoginItemSettings({ openAtLogin: false }); // what 1.1.0 used
    if (!on) { if (is() === 'enabled') app.setLoginItemSettings({ openAtLogin: false, ...o }); store.set('agent', ''); return; }
    if (is() === 'enabled' && store.data.agent === mark) return;
    if (is() === 'enabled') { app.setLoginItemSettings({ openAtLogin: false, ...o }); await new Promise((r) => setTimeout(r, 1200)); } // a new build: macOS has to meet it again
    for (let i = 0; i < 3 && is() !== 'enabled'; i++) { app.setLoginItemSettings({ openAtLogin: true, ...o }); await new Promise((r) => setTimeout(r, 900)); }
    store.set('agent', is() === 'enabled' ? mark : ''); if (is() !== 'enabled') trouble('companion', is());
  } catch (e) { trouble('companion', e); }
}

/* ---------- apps ---------- */
const mine = (id) => { const t = target(); return id === (MAC ? t.mac : t.win.toLowerCase()); };
async function refreshApps() {
  try {
    apps = (await native.apps()).filter((a) => !mine(a.id)); const f = await native.front(); if (f.id && !mine(f.id)) front = f;
    const want = [...apps].sort((a, b) => (b.id === front.id) - (a.id === front.id) || a.z - b.z).slice(0, 5), ids = want.map((a) => a.id);
    slots = [0, 1, 2, 3, 4].map((i) => (slots[i] && ids.includes(slots[i].id) ? { ...want.find((a) => a.id === slots[i].id), slot: i } : null)); // an app keeps its place while it is open
    for (const a of want) if (!slots.some((s) => s && s.id === a.id)) { const i = [2, 1, 3, 0, 4].find((n) => !slots[n]); if (i !== undefined) slots[i] = { ...a, slot: i }; }
    push();
  } catch (e) { trouble('apps', e); }
}
/** Remembers where a finished step happened, so that app can say so. */
function remember(t) { let best = '', n = 0; for (const [id, k] of spent) if (k > n) { best = id; n = k; } spent = new Map(); if (best && t) did.set(best, { text: t.result || t.text, at: Date.now() }); setTimeout(push, 9200); }

/* ---------- handing over ---------- */
async function refreshPermission() { const s = await native.status(); if (!!s.canType !== canType) { canType = !!s.canType; asked = false; push(); if (canType && runner.phase === 'stuck' && runner.why === 'permission') runner.again(); } return canType; }
let turn = Promise.resolve(); // one thing at a time goes into Skydive's box
function deliver(text, o = {}) { const p = turn.then(() => send(text, o)); turn = p.catch(() => {}); return p; }
async function send(text, { again, mid, how, alive, hurry, onWait, onText }) {
  await refreshPermission(); const x = { careful: conf().careful, report: conf().flow, again }, line = mid ? text : words(text, x), by = how || conf().how; onText?.(line); if (alive && !alive()) return { ok: false, why: 'cancelled' };
  if (!mid && conf().tidy && !tidied && canType) { tidied = true; await tidy(); }
  const r = await handOver({ native, target: target(), text: line, spoken: mid ? '' : words(text, { ...x, speak: true }), canType, how: by, mid, alive, hurry, onWait });
  if (r.instead) trouble('voice', 'typed instead: ' + r.instead); if (!r.ok && !['permission', 'cancelled'].includes(r.why)) trouble('handover', r.why + ' ' + (r.trail || '')); return r;
}
async function tidy() {
  if (!canType) return; const d = display(), a = d.workArea, top = anchor().y + BAR + 8 - a.y, left = Math.min(FAN, a.width * 0.2), rect = { x: a.x + left, y: a.y + top, width: a.width - left - 8, height: a.height - top - 8 };
  if (rect.width > 620 && rect.height > 380) await native.tidy(rect, d.bounds, [target().mac, target().win]);
}
async function untidy() { if (tidied) { tidied = false; await native.restore(); } }
let lastPhase = '', lastTask = '';
function onRunner(s) {
  store.set('list', runner.save()); const t = s.tasks.find((x) => x.id === lastTask);
  if (lastTask && lastTask !== s.currentId) { if (t && t.status === 'done') remember(t); else spent = new Map(); } lastTask = s.currentId;
  if (s.phase !== lastPhase) {
    const was = lastPhase; lastPhase = s.phase; if (!going()) untidy(); if (was === 'plan' && runner.running) did.clear();
    if (going() || ['run', 'landed'].includes(view)) { const v = auto(); if (v !== view && view !== 'settings') { setView(v); if (v === 'rest' && !sky.shown) panel.hide(); } }
    if (runner.running && !panel.isVisible()) panel.showInactive(); if (going()) showGlide(true); if (s.phase === 'landed') panel.showInactive();
  }
  push(); menu();
}

/* ---------- things the pages, the corners and the menu can ask for ---------- */
/** Parachute turned Skydive's listening on to speak this step, so it turns it off again. Listening uses up your Skydive allowance. */
async function endVoice(id) { if (!runner.spoke || (id && runner.current()?.id !== id)) return; runner.spoke = false; await native.stop(target()); }
const actions = {
  ready: () => snapshot(), open: () => open(), close: () => close(),
  size: (s) => { if (!s || !['rest', 'plan', 'run', 'landed', 'settings'].includes(s.view) || !Number.isFinite(s.w) || !Number.isFinite(s.h)) return; const was = sizes[s.view]; if (was && Math.abs(s.h - was.h) < 0.6 && Math.abs(s.w - was.w) < 0.6) return; sizes[s.view] = { w: s.w, h: s.h }; if (s.view === view) place(true); },
  hover: (on) => { if (!glide.isDestroyed() && !QUIET) glide.setIgnoreMouseEvents(!on, { forward: true }); },
  add: (t) => { const n = runner.add(t); if (n) { const k = String(t).trim().slice(0, 20000); store.set('recent', [k, ...store.data.recent.filter((x) => x !== k)].slice(0, 12)); } return n; }, recent: (i) => store.data.recent[i] || '',
  edit: (a) => runner.edit(a?.id, a?.text), remove: (id) => runner.remove(id), move: (a) => runner.move(a?.id, a?.to), join: (g) => runner.join(g), clear: () => { runner.clear(); settle(); }, repeat: () => { runner.repeat(); open(); },
  start: () => { if (!going() && MAC && !canType) refreshPermission(); runner.start(); }, done: async (id) => { await endVoice(id); return runner.done(id); }, skip: async (id) => { await endVoice(id); return runner.skip(id); }, sendNow: () => runner.sendNow(), goNow: () => runner.goNow(), back: () => { runner.back(); open(); }, sent: () => runner.sent(), retry: () => runner.again(), typeIt: () => runner.again('type'), speakIt: () => runner.again('speak'), carryOn: () => runner.carryOn(),
  report: async (t) => { const spoke = runner.spoke, k = await runner.report(t); if (k === 'done' && spoke) await native.stop(target()); return k; }, // typed into Parachute's box, normally by Skydive
  yes: () => reply('yes', say.yes()), no: () => reply('no', say.no()), answer: (t) => { const x = String(t || '').trim().slice(0, 1000); return x ? reply('answer', say.answer(x)) : false; }, more: () => reply('more', say.more(conf().careful)),
  stop: async () => { const idle = runner.phase === 'next', was = runner.stop(); if (!was) return; if (idle) return note('pause', 'Paused', 'ok'); note('pause', 'Pausing', 'wait'); const r = await native.stop(target()); note('pause', r.ok ? (r.blind ? 'Paused. Esc twice was sent to Skydive' : 'Paused. Skydive has stopped') : 'Parachute is paused, but Skydive may still be working. Press Esc twice', r.ok ? 'ok' : 'no'); },
  undo: () => ask('undo', say.undo() + say.then(conf().flow)), faster: () => ask('faster', say.faster()), slower: () => ask('slower', say.slower()),
  copy: () => { if (runner.message) clipboard.writeText(runner.message); return !!runner.message; },
  skydive: async () => { const t = await native.look(target()); if (!t.running || !t.shown) await native.open(target()); await native.show(target()); }, quit: () => app.quit(),
  app: async (id) => { const a = apps.find((x) => x.id === id); if (a) await native.activate(a); },
  settings: () => { setView('settings'); push(); if (QUIET) panel.showInactive(); else { panel.show(); panel.focus(); } openSince = Date.now(); }, closeSettings: () => { if (going()) settle(); else open(); },
  permission: async () => {
    // macOS remembers the exact build it allowed. After an update the switch can look on and do nothing, so Parachute first clears its own old entry. Only you can switch the new one on.
    if (MAC && installed() && !canType && !cleared) { cleared = true; await new Promise((r) => execFile('/usr/bin/tccutil', ['reset', 'Accessibility', 'com.neuremalabs.parachute'], { timeout: 5000 }, (e) => { if (e) trouble('permission', e.message); r(); })); }
    asked = true; push(); await native.askPermission(); if (MAC && !QUIET) { systemPreferences.isTrustedAccessibilityClient(true); /* puts Parachute in the list */ shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility').catch(() => {}); } },
  set: async (a) => {
    if (!a || !['how', 'careful', 'flow', 'tidy', 'eyes', 'hands', 'withSkydive', 'shortcut'].includes(a.key)) return false;
    if (a.key === 'shortcut') return setShortcut(String(a.value));
    if (a.key === 'how') { if (!['type', 'speak'].includes(a.value)) return false; store.set('settings', { ...conf(), how: a.value }); push(); return true; }
    const v = !!a.value; if (['eyes', 'hands'].includes(a.key) && v && !(await camera())) { push(); return false; }
    store.set('settings', { ...conf(), [a.key]: v }); if (a.key === 'withSkydive') companion(); push();
    if (v && ((a.key === 'eyes' && !store.data.eyes.model) || (a.key === 'hands' && !store.data.finger.model))) actions.calibrate(a.key); return true;
  },
  calibrate: async (what) => { if (!['eyes', 'hands'].includes(what) || going() || !conf()[what] || !(await camera())) return false; layGlide(); panel.hide(); glide.showInactive(); push(); glide.webContents.send('note', { calibrate: what }); return true; },
  calibrated: (r) => { // what the set-up found out: a model, and which corners it can be trusted with
    if (r?.cancelled) { if (r.what === 'eyes' && !store.data.eyes.model) store.set('settings', { ...conf(), eyes: false }); }
    else if (r && ['eyes', 'hands'].includes(r.what)) { const k = r.what === 'eyes' ? 'eyes' : 'finger', ok = r.model ? Object.fromEntries(['tl', 'tr', 'bl', 'br'].map((z) => [z, !!r.ok?.[z]])) : {}; store.set(k, { model: r.model || null, ok }); }
    actions.settings();
  },
  clicked: (p) => { const b = glide.getBounds(); if (Array.isArray(p) && p.every(Number.isFinite)) glide.webContents.send('note', { clicked: [p[0] - b.x, p[1] - b.y] }); }, // you look at what you click, which keeps your eyes lined up
  corner: (n) => { const p = runner.phase; return { pause: () => runner.running && actions.stop(), resume: () => p === 'stopped' && runner.carryOn(), undo: () => runner.running && actions.undo(), slower: () => p === 'working' && actions.slower(), faster: () => p === 'working' && actions.faster(), done: () => p === 'check' && actions.done(runner.current()?.id), more: () => p === 'check' && actions.more() }[n]?.(); },
};
/** Tells Skydive something about the open step, and says "has it" only once the words have left Skydive's box. */
async function tell(name, text) {
  busy = name; push(); try { return await deliver(text, { mid: true }); } finally { busy = ''; push(); }
}
const failed = (r) => r.why === 'permission' ? 'Parachute needs Accessibility turned on' : r.why === 'draft' ? 'Skydive’s box has your own text in it' : r.why === 'waiting' ? `Skydive is waiting for you${r.asks ? ' to press “' + r.asks + '”' : ''}` : 'That didn’t reach Skydive. Nothing changed';
async function ask(name, text) {
  if (!runner.running) return; if (busy || ['handing', 'next', 'stuck'].includes(runner.phase)) return note(name, 'One moment', 'wait'); note(name, 'Asking Skydive', 'wait');
  const was = runner.phase, r = await tell(name, text); if (r.ok && ['check', 'ask'].includes(was) && runner.phase === was) runner.toWorking(r.blind ? 'blind' : ''); note(name, r.ok ? (r.blind ? 'Typed into Skydive' : 'Skydive has it') : failed(r), r.ok ? 'ok' : 'no');
}
/** Your answer to Skydive, from the pill. */
async function reply(name, text) {
  if (busy || !['ask', 'check'].includes(runner.phase)) return false; const id = runner.current()?.id, r = await tell(name, text + say.then(conf().flow));
  if (r.ok && runner.current()?.id === id && ['ask', 'check'].includes(runner.phase)) runner.toWorking(r.blind ? 'blind' : ''); if (!r.ok) note('', failed(r), 'no'); else if (name === 'more') note('more', 'Skydive has it', 'ok'); return !!r.ok;
}
let looking = false, tick = 0;
async function watch() { // Skydive's own panel is the only thing Parachute can see for itself
  if (looking || !canType || !native.sees || !runner.running || ['handing', 'next'].includes(runner.phase)) return; looking = true;
  try { const l = await native.look(target(), runner.message); if (l.state) runner.seen(l); } catch (e) { trouble('watch', e); } finally { looking = false; }
}
async function beat() { // once in a while: which app is in front, and has permission arrived
  tick++; if (!canType || tick % 8 === 0) refreshPermission(); if (!going() && !glide.isVisible()) return;
  const f = await native.front(); if (f.id && !mine(f.id)) { if (runner.phase === 'working') spent.set(f.id, (spent.get(f.id) || 0) + 1); if (f.title !== front.title || f.id !== front.id) { front = f; push(); } } if (tick % 3 === 0 && glide.isVisible()) refreshApps();
}
async function camera() { if (!MAC || QUIET) return true; const s = systemPreferences.getMediaAccessStatus('camera'); if (s === 'granted') return true; if (s === 'not-determined') return systemPreferences.askForMediaAccess('camera'); shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Camera').catch(() => {}); return false; }
function setShortcut(k) {
  let ok = false; const old = conf().shortcut; globalShortcut.unregisterAll();
  try { ok = globalShortcut.register(k, toggle); } catch {}
  if (ok) store.set('settings', { ...conf(), shortcut: k }); else if (k !== old) { try { shortcutOK = globalShortcut.register(old, toggle); } catch {} push(); return false; }
  shortcutOK = ok; push(); menu(); return ok;
}
function menu() {
  if (!tray) return; const n = runner.tasks.filter((t) => t.status === 'todo').length, items = [{ label: 'Open Parachute', click: () => open(), ...(shortcutOK ? { accelerator: conf().shortcut } : {}) }];
  if (runner.running) items.push({ label: 'Pause', click: actions.stop });
  items.push({ type: 'separator' }, { label: 'Settings', click: () => actions.settings() }, { label: 'Quit Parachute', click: () => app.quit() });
  tray.setContextMenu(Menu.buildFromTemplate(items)); tray.setToolTip(n ? `Parachute, ${n} to do` : 'Parachute');
}

const began = Date.now();
app.on('second-instance', (_e, argv) => { if (!argv.includes('--with-skydive') && !argv.includes('--hidden')) open(); }); app.on('activate', () => { if (panel && !(WITH && Date.now() - began < 4000) && !panel.isFocused()) open(); }); app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; if (runner) { runner.halt(); runner.pause(); store.set('list', runner.save()); store.flush(); } native?.close(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.whenReady().then(async () => {
  store = new Store(path.join(app.getPath('userData'), 'parachute.json'), { settings: { shortcut: MAC ? 'Control+Shift+Space' : 'Alt+Shift+Space', how: 'type', careful: true, flow: true, tidy: true, eyes: false, hands: false, withSkydive: true, stay: false }, list: { tasks: [], phase: 'plan' }, eyes: { model: null, ok: {} }, finger: { model: null, ok: {} }, recent: [], agent: '', target: { mac: 'com.openai.sky.dive', win: 'Skydive.exe' } });
  if (store.data.eyes.model && !store.data.eyes.model.v) store.set('eyes', { model: null, ok: {} }); // set up again: this version learns your eyes in a better way
  if (!store.data.eyes.model && conf().eyes) store.set('settings', { ...conf(), eyes: false });
  protocol.handle('app', (req) => {
    const u = new URL(req.url), rel = path.normalize(decodeURIComponent(u.pathname)).replace(/^([/\\])+/, '');
    const model = ['face_landmarker.task', 'hand_landmarker.task'].includes(rel), file = model ? resource('assets/' + rel) : path.join(UI, rel);
    if (u.host !== 'parachute' || (!model && !file.startsWith(UI + path.sep))) return new Response('', { status: 404 });
    return fs.promises.readFile(file).then((d) => new Response(d, { headers: { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' } }), () => new Response('', { status: 404 }));
  });
  const ses = session.defaultSession; // Parachute's pages can load their own files and nothing else
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(app:|file:|devtools:|blob:app:|data:)/.test(d.url) }));
  const allow = (wc, p, d) => p === 'media' && glide && wc === glide.webContents && (conf().eyes || conf().hands) && !(d?.mediaTypes || []).includes('audio');
  ses.setPermissionRequestHandler((wc, p, cb, d) => cb(allow(wc, p, d))); ses.setPermissionCheckHandler((wc, p) => allow(wc, p));
  if (DEV && process.env.PARACHUTE_PRACTICE) native = require(path.resolve(process.env.PARACHUTE_PRACTICE)).make(); // tests, never in the shipped app
  else if (MAC) { const { Mac } = require('./native/mac'); native = new Mac(resource(app.isPackaged ? 'parachute-helper' : 'build/out/parachute-helper')); }
  else { const { Win } = require('./native/win'); native = new Win({ fileIcon: async (p) => { const i = await app.getFileIcon(p, { size: 'large' }); return i.isEmpty() ? '' : i.toDataURL(); }, toPhysical: (r) => screen.dipToScreenRect(null, r), toDip: (r) => screen.screenToDipRect(null, r), openLink: async (l) => { if (!app.getApplicationNameForProtocol(l)) return false; await shell.openExternal(l); return true; } }); }
  native.on('front', (f) => { if (mine(f.id)) return; const same = front.id === f.id; front = f; if (glide?.isVisible()) same ? push() : refreshApps(); }); native.on('audio', (m) => runner?.asking(m.waiting)); native.on('voice', (m) => runner?.voice(m.step)); native.on('apps', () => glide?.isVisible() && refreshApps());
  runner = new Runner({ deliver, onChange: onRunner, saved: store.data.list, goesOn: () => conf().flow, ...(QUIET && process.env.PARACHUTE_GAP ? { gap: +process.env.PARACHUTE_GAP } : {}) }); lastPhase = runner.phase; lastTask = runner.current()?.id || '';
  ipcMain.handle('do', (e, what, arg) => { if (!e.senderFrame || new URL(e.senderFrame.url).host !== 'parachute' || !Object.hasOwn(actions, what)) return null; return actions[what](arg); });
  panel = make('panel.html', { width: 200, height: BAR, hasShadow: MAC }); glide = make('glide.html', { width: 800, height: 600, focusable: false }); glide.setIgnoreMouseEvents(true, { forward: true });
  panel.on('blur', () => { if (!conf().stay && !quitting && ['plan', 'landed'].includes(view) && Date.now() - openSince > 400) settle(); });
  if (!QUIET) tray = new Tray(MAC ? nativeImage.createFromPath(resource('assets/trayTemplate.png')) : nativeImage.createFromPath(resource('assets/tray.png'))); if (!MAC) tray?.on('click', () => toggle());
  setShortcut(conf().shortcut); menu(); refreshPermission();
  screen.on('display-metrics-changed', () => { layGlide(); place(); });
  setInterval(watch, 400); setInterval(() => beat().catch((e) => trouble('beat', e)), 1500);
  await Promise.all([panel, glide].map((w) => new Promise((r) => (w.webContents.isLoading() ? w.webContents.once('did-finish-load', r) : r()))));
  native.on('skydive', onSkydive); onSkydive(await native.follow(target()) || {});
  if (!WITH && !app.getLoginItemSettings().wasOpenedAtLogin) open(); else if (going()) settle();
  companion();
});
