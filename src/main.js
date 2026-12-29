'use strict';
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, protocol, screen, session, shell, systemPreferences } = require('electron');
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const { Store } = require('./core/store'), { Watch } = require('./core/watch'), { request, outcome } = require('./core/ask');
const MAC = process.platform === 'darwin', UI = path.join(__dirname, 'ui'), DEV = !app.isPackaged, QUIET = !!process.env.PARACHUTE_QUIET; // QUIET: tests that stay out of your way
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const AGENT = 'com.neuremalabs.parachute.companion.plist', WITH = process.argv.includes('--with-skydive') || process.argv.includes('--hidden'), HOME = { undo: 'tl', faster: 'tr', slower: 'bl', stop: 'br' }, ZS = Object.values(HOME);

app.setName('Parachute'); app.enableSandbox();
// Errors go to a small file on this computer, so a problem can be looked into. Nothing you say, type or ask for is ever written there.
function trouble(where, e) { try { const f = path.join(app.getPath('userData'), 'errors.log'); fs.mkdirSync(path.dirname(f), { recursive: true }); if (fs.existsSync(f) && fs.statSync(f).size > 200000) fs.renameSync(f, f + '.old'); fs.appendFileSync(f, `${new Date().toISOString()} ${app.getVersion()} ${process.platform} ${where}: ${(e && e.stack) || e}\n`); } catch {} }
process.on('uncaughtException', (e) => trouble('uncaught', e)); process.on('unhandledRejection', (e) => trouble('unhandled', e));
app.on('child-process-gone', (_e, d) => trouble('process', `${d.type} ${d.reason} ${d.exitCode}`));
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!MAC) app.setAppUserModelId('com.neuremalabs.parachute'); else if (QUIET) app.dock?.hide();

let store, watch, native, home, glide, learn = null, learning = null, tray, quitting = false, canType = false, known = false, asked = false, cleared = false, strip = '', apps = [], front = {}, slots = [], sky = { running: false, shown: false }, helloUntil = 0, practiceUntil = 0, tried = '', busy = '', deaf = '', hearing = false, wasOn = false, last = '';
const conf = () => store.data.settings, target = () => store.data.target, resource = (n) => (app.isPackaged ? path.join(process.resourcesPath, n) : path.join(__dirname, '..', n)), practising = () => practiceUntil > Date.now(), hello = () => helloUntil > Date.now();

/* ---------- where things are ---------- */
const display = () => (sky.shown && Number.isFinite(sky.x) ? screen.getDisplayMatching({ x: Math.round(sky.x), y: Math.round(sky.y), width: Math.round(sky.width), height: Math.round(sky.height) }) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()));
/** Eyes and finger are learned for one screen: another screen has another size, and its camera sits elsewhere. */
const screenKey = (d = display()) => `${d.workArea.width}x${d.workArea.height}${d.internal ? '' : '@' + d.id}`;
const learned = (what) => store.data[what][screenKey()] || null;

/* ---------- the camera ---------- */
const camera = () => (native.camera ? native.camera() : QUIET ? 'granted' : systemPreferences.getMediaAccessStatus('camera')), able = () => !!((conf().eyes && learned('eyes')) || (conf().hands && learned('hands')));
/** On only while the corners are there to be used, and never before you have set something up. */
const wants = () => able() && !learning && !hello() && (practising() || watch.on || watch.after);
let cam = 'granted', camAsked = false; const NOCAM = ['denied', 'restricted', 'not-determined'];
/** Your computer decides about the camera. After an update macOS may want to hear it again, so ask once, the first time it is needed. */
function mindCamera() { cam = camera(); if (MAC && !QUIET && cam === 'not-determined' && !camAsked && wants()) { camAsked = true; systemPreferences.askForMediaAccess('camera').then(live, () => {}); } }

/* ---------- what the pages see ---------- */
function snapshot() {
  const c = conf(), on = watch.on, corners = practising() || on ? ZS : watch.after ? ['tl'] : [], e = learned('eyes'), f = learned('hands');
  return { version: app.getVersion(), mac: MAC, needs: native.sees && known && !canType, asked, settings: { withSkydive: c.withSkydive, hear: c.hear }, sky: { running: sky.running, shown: sky.shown }, on, live: on || practising(), busy: watch.busy, says: watch.note, task: watch.view(), practice: practising(), tried, hello: hello(), corners: hello() ? ZS : corners, camera: wants() && !NOCAM.includes(cam), noCam: cam !== 'not-determined' && NOCAM.includes(cam),
    side: strip === 'left' ? 'right' : 'left', canHear: MAC && parseInt(process.getSystemVersion(), 10) >= 26, deaf, learning,
    eyes: { use: c.eyes, model: e?.model || null, ok: e?.ok, reach: e?.reach, bias: e?.bias || [0, 0], miss: e?.miss, elsewhere: !e && Object.keys(store.data.eyes).length > 0 }, finger: { use: c.hands, model: f?.model || null, ok: f?.ok, reach: f?.reach, miss: f?.miss },
    apps: slots.filter(Boolean).map((a) => ({ id: a.id, name: a.name, badge: a.badge, slot: a.slot, active: a.id === front.id, title: a.id === front.id ? front.title || '' : '' })) };
}
const up = () => !quitting && !!glide && !glide.isDestroyed() && glide.isVisible();
const pages = () => [home, glide].filter((w) => w && !w.isDestroyed()); // the set-up window takes one look when it opens, and is left alone after that
function push() { const s = snapshot(), j = JSON.stringify(s); if (j === last) return; last = j; for (const w of pages()) w.webContents.send('state', s); layGlide(); if (!home.isDestroyed()) home.setProgressBar(s.task && s.task.state === 'busy' && s.task.more ? s.task.pct : -1); }
/** A few words about what a corner did, shown at that corner. */
const note = (z, text, tone = '') => { for (const w of pages()) w.webContents.send('note', { z, text, tone }); };

/* ---------- windows ---------- */
function make(page, opts) {
  const w = new BrowserWindow({ show: false, title: 'Parachute', fullscreenable: false, maximizable: false, resizable: false, webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false, devTools: DEV }, ...opts });
  if (QUIET) { w.setOpacity(0); if (page !== 'glide.html') w.setIgnoreMouseEvents(true); } w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.webContents.on('render-process-gone', (_e, d) => { trouble('page ' + page, d.reason); if (w === learn) return endLearning(); if (!quitting && !w.isDestroyed()) { last = ''; w.webContents.reload(); } }); w.loadURL('app://parachute/' + page); return w;
}
/** The corners, the icons and the task. A drawing over your screen that nothing can click, focus or be stopped by: this is set once, here, and never changed. */
function makeGlide() {
  glide = make('glide.html', { width: 800, height: 600, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, focusable: false, skipTaskbar: true, minimizable: false, alwaysOnTop: true, ...(MAC ? { type: 'panel' } : {}) });
  glide.setIgnoreMouseEvents(true); glide.setAlwaysOnTop(true, 'floating'); if (MAC) glide.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); else glide.setContentProtection(true); // on Windows this keeps the drawings out of what Skydive sees of your screen
}
function makeHome() {
  home = make('home.html', { width: 384, height: 672, useContentSize: true, minimizable: true, backgroundColor: '#f4f1fb', titleBarStyle: MAC ? 'hiddenInset' : 'hidden', ...(MAC ? { trafficLightPosition: { x: 16, y: 16 } } : { titleBarOverlay: { color: '#00000000', symbolColor: '#5b556d', height: 38 } }) });
  home.on('close', (e) => { if (!quitting) { e.preventDefault(); if (practising()) actions.practice(false); home.hide(); } });
}
function layGlide() { // there only while it has something to show
  if (quitting || glide.isDestroyed()) return; const s = watch.on || watch.after || practising() || hello() || !!watch.view(), b = display().workArea, was = glide.getBounds(); if (['x', 'y', 'width', 'height'].some((k) => was[k] !== b[k])) glide.setBounds(b);
  if (s && !learning) { if (!glide.isVisible()) { glide.showInactive(); refreshApps(); } } else if (glide.isVisible()) glide.hide();
}
function open() { if (learn) return learn.focus(); if (QUIET) home.showInactive(); else { home.show(); home.focus(); } push(); }

/* ---------- set-up ---------- */
async function startLearning(what, quick) {
  if (learn) return false; const may = await allowed('camera'); cam = camera(); if (!may || learn) { last = ''; push(); return false; } practiceUntil = 0; learning = { what, quick: !!quick }; home.hide(); layGlide(); last = ''; push();
  learn = make('learn.html', { ...display().workArea, frame: false, movable: false, minimizable: false, hasShadow: false, skipTaskbar: true, backgroundColor: '#f4f1fb' }); const w = learn; if (!QUIET) w.setAlwaysOnTop(true, 'floating');
  // This one does cover your screen, so there is always a way out: Esc, its Stop button, or switching to another app.
  w.webContents.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && i.key === 'Escape') endLearning(); }); w.on('unresponsive', endLearning); w.on('closed', () => { if (learn === w) endLearning(); });
  if (!QUIET) { w.on('blur', () => { if (!w.isDestroyed()) w.setAlwaysOnTop(false); }); w.on('focus', () => { if (!w.isDestroyed()) w.setAlwaysOnTop(true, 'floating'); }); }
  w.webContents.once('did-finish-load', () => { if (w.isDestroyed()) return; if (QUIET) w.showInactive(); else { w.show(); w.focus(); } }); return true;
}
function endLearning() { const w = learn; learn = null; learning = null; if (w && !w.isDestroyed()) w.destroy(); last = ''; if (!quitting) open(); }

/* ---------- Skydive ---------- */
let goodbye;
function onSkydive(s) { // its panel appeared, moved or went away
  const was = sky; sky = { running: !!s.running, shown: !!s.shown, x: s.x, y: s.y, width: s.width, height: s.height }; clearTimeout(goodbye); lookAt = 0;
  if (!native.sees) watch.see({ running: sky.running, shown: sky.shown, state: sky.shown ? 'unknown' : 'hidden' }); else if (!sky.running) watch.see({ running: false });
  if (sky.shown && !was.shown && ready()) { helloUntil = Date.now() + 3200; setTimeout(live, 3300); } live(); // it opened: the corners show themselves once, with their names, then leave
  if (MAC && was.running && !sky.running && installed() && conf().withSkydive) goodbye = setTimeout(() => { if (!sky.running && !home.isVisible() && !learn) app.quit(); }, 15000); // opened with Skydive, closed with Skydive
}
const ready = () => canType && able();
/** After every look: start and stop what only makes sense while Skydive is at it. */
function live() {
  const on = watch.on || practising(); if (on !== wasOn) { wasOn = on; native.inputs?.(target(), on); if (on) refreshApps(); }
  const ears = conf().hear && watch.state === 'listening' && !practising(); if (ears !== hearing) { hearing = ears; heard = { text: '', at: 0 }; Promise.resolve(native.hear?.(ears)).then((r) => { const no = ears && r && r.ok === false ? r.why || 'nomic' : ''; if (no !== deaf) { deaf = no; if (no) trouble('hear', no); push(); } }); }
  mindCamera(); layGlide(); push();
}
let looking = false, lookAt = 0;
async function look() { // Skydive's own panel is the only thing Parachute can see for itself
  if (quitting || looking || !native.sees || !canType || !sky.running || Date.now() < lookAt) return; looking = true;
  try { const l = await native.look(target()); if (l.state) watch.see(l); lookAt = Date.now() + (watch.on ? 350 : sky.shown ? 800 : 4000); live(); } catch (e) { trouble('look', e); } finally { looking = false; }
}
let heard = { text: '', at: 0 };
function onHeard(m) { if (!m.final || !hearing) return; const t = Date.now(); heard = { text: (t - heard.at < 3500 ? heard.text + ' ' : '') + String(m.text).trim(), at: t }; if (watch.ask(heard.text) || watch.ask(m.text)) push(); } // one request is often said in two breaths

/* ---------- opening with Skydive ---------- */
const installed = () => app.isPackaged && (!MAC || /^(?:\/Users\/[^/]+)?\/Applications\//.test(app.getPath('exe')));
/** macOS keeps a tiny watcher running (see `watch` in native-mac/main.swift). Windows starts Parachute, hidden, when you sign in. */
async function companion() {
  if (!installed()) return; const on = conf().withSkydive;
  try {
    if (!MAC) return app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] });
    const o = { type: 'agentService', serviceName: AGENT }, mark = app.getVersion() + ' ' + Math.round(fs.statSync(app.getPath('exe')).mtimeMs), is = () => app.getLoginItemSettings(o).status;
    if (!on) { if (is() === 'enabled') app.setLoginItemSettings({ openAtLogin: false, ...o }); store.set('agent', ''); return; }
    if (is() === 'enabled' && store.data.agent === mark) return;
    if (is() === 'enabled') { app.setLoginItemSettings({ openAtLogin: false, ...o }); await new Promise((r) => setTimeout(r, 1200)); } // a new build: macOS has to meet it again
    for (let i = 0; i < 3 && is() !== 'enabled'; i++) { app.setLoginItemSettings({ openAtLogin: true, ...o }); await new Promise((r) => setTimeout(r, 900)); }
    store.set('agent', is() === 'enabled' ? mark : ''); if (is() !== 'enabled') trouble('companion', is());
  } catch (e) { trouble('companion', e); }
}

/* ---------- apps ---------- */
const mine = (id) => { const t = target(); return !id || id === (MAC ? t.mac : t.win.toLowerCase()) || id === 'com.neuremalabs.parachute' || id === 'parachute.exe'; };
let gathering = false;
async function refreshApps() {
  if (gathering) return; gathering = true;
  try {
    apps = (await native.apps()).filter((a) => !mine(a.id)); const f = await native.front(); if (!mine(f.id)) { front = f; watch.front(f); }
    const want = [...apps].sort((a, b) => (b.id === front.id) - (a.id === front.id) || a.z - b.z).slice(0, 5), ids = want.map((a) => a.id);
    slots = [0, 1, 2, 3, 4].map((i) => (slots[i] && ids.includes(slots[i].id) ? { ...want.find((a) => a.id === slots[i].id), slot: i } : null)); // an app keeps its place while it is open
    for (const a of want) if (!slots.some((s) => s && s.id === a.id)) { const i = [2, 1, 3, 0, 4].find((n) => !slots[n]); if (i !== undefined) slots[i] = { ...a, slot: i }; }
    push();
  } catch (e) { trouble('apps', e); } finally { gathering = false; }
}

/* ---------- what the pages and the menus can ask for ---------- */
async function refreshPermission() { const s = await native.status(); if (s.strip !== undefined) strip = s.strip; known = true; if (!!s.canType !== canType) { canType = !!s.canType; asked = false; lookAt = 0; } push(); return canType; }
/** The camera or the microphone: macOS asks you once, and only you can answer. */
async function allowed(what) {
  if (QUIET) return true; if (!MAC) { if (what !== 'camera' || camera() !== 'denied') return true; shell.openExternal('ms-settings:privacy-webcam').catch(() => {}); return false; } const s = systemPreferences.getMediaAccessStatus(what); if (s === 'granted') return true; if (s === 'not-determined') return systemPreferences.askForMediaAccess(what); shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?Privacy_${what === 'camera' ? 'Camera' : 'Microphone'}`).catch(() => {}); return false;
}
const actions = {
  ready: () => snapshot(), icon: (id) => apps.find((a) => a.id === id)?.icon || '',
  /** A corner was held for two seconds, or clicked in the window. It says what really happened, never what was hoped. */
  corner: async (name) => {
    const z = HOME[name]; if (!z) return; if (practising()) { tried = name; note(z, 'Works', 'ok'); return push(); }
    if (name === 'stop') { if (!watch.on) return; note(z, 'Stopping', 'wait'); const r = await native.stop(target()); if (r.ok) watch.stopped(); lookAt = 0; return note(z, r.ok ? (r.blind ? 'Esc twice was sent' : 'Skydive has stopped') : 'It may still be working. Press Esc twice', r.ok ? 'ok' : 'no'); }
    if (!watch.on && !(name === 'undo' && watch.after)) return; if (busy) return note(z, 'One moment', 'wait');
    busy = name; note(z, 'Asking Skydive', 'wait'); try { const r = await request(native, target(), name); if (!r.ok) trouble('corner', `${name} ${r.why || ''} ${r.trail || ''}`); note(z, outcome(r), r.ok ? 'ok' : 'no'); } finally { busy = ''; lookAt = 0; }
  },
  practice: (on) => { practiceUntil = on && able() ? Date.now() + 120000 : 0; tried = ''; live(); },
  set: async (a) => {
    if (!a || !['eyes', 'hands', 'hear', 'withSkydive'].includes(a.key)) return false; const v = !!a.value;
    if (v && ['eyes', 'hands'].includes(a.key) && !learned(a.key)) { last = ''; push(); return startLearning(a.key); }
    if (v && a.key === 'hear') { deaf = ''; if (!(await allowed('microphone'))) { deaf = 'permission'; last = ''; push(); return false; } }
    store.set('settings', { ...conf(), [a.key]: v }); if (a.key === 'withSkydive') companion(); live(); return true;
  },
  learn: (a) => (a && ['eyes', 'hands'].includes(a.what) ? startLearning(a.what, a.quick && learned(a.what)) : false),
  learned: (r) => { // what the set-up found out: a model, which corners it can be trusted with, and how close it lands
    if (!learning) return; const { what } = learning, k = screenKey(), nums = (l) => Array.isArray(l) && l.every(Number.isFinite);
    if (r && !r.cancelled && r.model && typeof r.model === 'object') { store.set(what, { ...store.data[what], [k]: { model: r.model, ok: Object.fromEntries(ZS.map((z) => [z, !!r.ok?.[z]])), reach: r.reach || {}, miss: +r.miss || 0, bias: [0, 0] } }); store.set('settings', { ...conf(), [what]: true }); }
    else if (r && nums(r.bias) && store.data[what][k]) store.set(what, { ...store.data[what], [k]: { ...store.data[what][k], bias: r.bias } }); endLearning();
  },
  bias: (b) => { const k = screenKey(), e = store.data.eyes[k]; if (e && Array.isArray(b) && b.length === 2 && b.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.2)) { store.set('eyes', { ...store.data.eyes, [k]: { ...e, bias: b } }); last = JSON.stringify(snapshot()); } }, // the page already has it
  skydive: async () => { await native.open(target()); lookAt = 0; },
  permission: async () => {
    // macOS remembers the exact build it allowed. After an update the switch can look on and do nothing, so Parachute first clears its own old entry. Only you can switch the new one on.
    if (MAC && installed() && !canType && !cleared) { cleared = true; await new Promise((r) => execFile('/usr/bin/tccutil', ['reset', 'Accessibility', 'com.neuremalabs.parachute'], { timeout: 5000 }, (e) => { if (e) trouble('permission', e.message); r(); })); }
    asked = true; push(); await native.askPermission(); if (MAC && !QUIET) { systemPreferences.isTrustedAccessibilityClient(true); /* puts Parachute in the list */ shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility').catch(() => {}); }
  },
  quit: () => app.quit()
};
let tick = 0, near = '';
async function beat() { // once in a while: has permission arrived, which app is in front, and how far along is it
  if (quitting) return; tick++; if (cam !== camera()) live(); if (native.sees ? !canType || tick % 6 === 0 : tick === 1) await refreshPermission(); if (practiceUntil && !practising()) { practiceUntil = 0; live(); } if (!up()) return;
  const f = await native.front(); if (!mine(f.id) && (f.title !== front.title || f.id !== front.id)) { front = f; watch.front(f); } watch.move(); if (tick % 4 === 0) await refreshApps(); live();
}
function menus() {
  const items = [{ label: 'Open Parachute', click: open }, { label: 'Try the corners', click: () => { open(); actions.practice(true); } }, { type: 'separator' }, { label: 'Quit Parachute', click: () => app.quit() }];
  if (tray) { tray.setContextMenu(Menu.buildFromTemplate(items)); tray.setToolTip('Parachute'); } if (MAC) { app.dock?.setMenu(Menu.buildFromTemplate(items.slice(0, 2))); Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'windowMenu' }])); } else Menu.setApplicationMenu(null);
}

app.on('second-instance', (_e, argv) => { if (!argv.includes('--with-skydive') && !argv.includes('--hidden')) open(); }); app.on('activate', () => { if (home && !learn && !home.isVisible() && Date.now() - began > 2500) open(); }); app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; store?.set('pace', Math.round(watch.pace)); store?.flush(); native?.close(); }); const began = Date.now();
app.whenReady().then(async () => {
  // A file of its own: the list and settings of the version with tasks (1.2) stay untouched beside it.
  store = new Store(path.join(app.getPath('userData'), 'corners.json'), { settings: { eyes: true, hands: true, hear: false, withSkydive: true }, eyes: {}, hands: {}, pace: 40000, agent: '', target: { mac: 'com.openai.sky.dive', win: 'Skydive.exe' } }); watch = new Watch({ pace: store.data.pace });
  protocol.handle('app', (req) => {
    const u = new URL(req.url), rel = path.normalize(decodeURIComponent(u.pathname)).replace(/^([/\\])+/, ''), model = ['face_landmarker.task', 'hand_landmarker.task'].includes(rel), file = model ? resource('assets/' + rel) : path.join(UI, rel);
    if (u.host !== 'parachute' || (!model && !file.startsWith(UI + path.sep))) return new Response('', { status: 404 });
    return fs.promises.readFile(file).then((d) => new Response(d, { headers: { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' } }), () => new Response('', { status: 404 }));
  });
  const ses = session.defaultSession; // Parachute's pages can load their own files and nothing else
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(app:|file:|devtools:|blob:app:|data:)/.test(d.url) }));
  const allow = (wc, p, d) => p === 'media' && ((glide && wc === glide.webContents) || (learn && wc === learn.webContents)) && !(d?.mediaTypes || []).includes('audio'); ses.setPermissionRequestHandler((wc, p, cb, d) => cb(allow(wc, p, d))); ses.setPermissionCheckHandler((wc, p) => allow(wc, p));
  if (DEV && process.env.PARACHUTE_PRACTICE) native = require(path.resolve(process.env.PARACHUTE_PRACTICE)).make(); // tests, never in the shipped app
  else if (MAC) { const { Mac } = require('./native/mac'); native = new Mac(resource(app.isPackaged ? 'parachute-helper' : 'build/out/parachute-helper')); }
  else { const { Win } = require('./native/win'); native = new Win({ fileIcon: async (p) => { const i = await app.getFileIcon(p, { size: 'large' }); return i.isEmpty() ? '' : i.toDataURL(); }, toDip: (r) => screen.screenToDipRect(null, r), openLink: async (l) => { if (!app.getApplicationNameForProtocol(l)) return false; await shell.openExternal(l); return true; } }); }
  native.on('front', (f) => { if (mine(f.id) || !up()) return; front = f; watch.front(f); refreshApps(); }); native.on('apps', () => up() && refreshApps()); native.on('heard', onHeard);
  native.on('click', (p) => { if (!up()) return; const b = glide.getBounds(); glide.webContents.send('note', { click: [p.x - b.x, p.y - b.y] }); }); // you look at what you click, which keeps your eyes lined up
  ipcMain.handle('do', (e, what, arg) => { if (!e.senderFrame || new URL(e.senderFrame.url).host !== 'parachute' || !Object.hasOwn(actions, what)) return null; return actions[what](arg); });
  makeHome(); makeGlide(); if (!QUIET) tray = new Tray(nativeImage.createFromPath(resource(MAC ? 'assets/trayTemplate.png' : 'assets/tray.png'))); if (!MAC) tray?.on('click', open); menus();
  screen.on('display-metrics-changed', live); await Promise.all(pages().map((w) => new Promise((r) => (w.webContents.isLoading() ? w.webContents.once('did-finish-load', r) : r())))); await refreshPermission();
  native.on('skydive', onSkydive); onSkydive((await native.follow(target())) || {}); setInterval(look, 200); setInterval(() => beat().catch((e) => trouble('beat', e)), 1000);
  setInterval(() => { if (!up()) return; const p = screen.getCursorScreenPoint(), b = glide.getBounds(), k = p.x + ',' + p.y; if (k !== near) { near = k; glide.webContents.send('note', { near: [p.x - b.x, p.y - b.y] }); } }, 120);
  if (!WITH && !app.getLoginItemSettings().wasOpenedAtLogin) open(); else if (!Object.keys(store.data.eyes).length && !Object.keys(store.data.hands).length) home.showInactive(); companion(); // not set up yet: say so, without taking over
});
