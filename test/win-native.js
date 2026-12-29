// Runs inside Windows (or Wine). Notepad stands in for Skydive.
const { Win } = require(process.env.WINJS || '../src/native/win.js'); const { spawn } = require('child_process'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fs = require('fs'), LOG = process.env.LOG, DIALOG = fs.existsSync('C:\\windows\\system32\\winecfg.exe') ? 'winecfg.exe' : 'winver.exe'; // a small window that Esc closes, there and here
const say = (l) => (LOG ? fs.appendFileSync(LOG, l + '\n') : console.log(l)); // Wine can't always show a console
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; say((c ? 'ok   ' : 'FAIL ') + n + (x === undefined ? '' : '  ' + JSON.stringify(x))); };
(async () => {
  const w = new Win(), t = { win: 'notepad.exe' }, u = w.k.load('user32.dll'), k = w.k;
  const seen = []; w.on('skydive', (x) => seen.push(x)); const find = u.func('intptr_t __stdcall FindWindowExW(intptr_t p, intptr_t a, str16 c, str16 t)'), msg = u.func('intptr_t __stdcall SendMessageW(intptr_t h, uint32 m, uintptr_t w, _Out_ uint16_t *l)');
  const text = (h) => { const e = find(h, 0, 'Edit', null) || find(h, 0, 'RichEditD2DPT', null), b = new Uint16Array(4096), n = Number(msg(e, 0x0d, 4096, b)); return w.str(b, n); };
  const S = (id, title) => w.isSkydive({ id, title }, { win: 'Skydive.exe' }); ok('knows Skydive inside the ChatGPT app, and nothing else', S('chatgpt.exe', 'Skydive') && S('codex.exe', 'Skydive Launcher') && S('skydive.exe', '') && !S('chatgpt.exe', 'ChatGPT') && !S('chrome.exe', 'Skydive review') && !S('notepad.exe', 'Skydive.txt'));
  ok('without Skydive it says so', (await w.open(t)).why === 'missing' && (await w.follow(t)).shown === false); ok('Skydive closed is noticed', !(await w.look(t)).running); ok('and nothing is typed', (await w.hand(t, 'x')).ok === false);
  const p = spawn('notepad.exe', { stdio: 'ignore' }), q = spawn(DIALOG, { stdio: 'ignore' }); q.on('error', () => {}); p.on('error', (e) => say(e.message)); let l = []; for (let i = 0; i < 25 && !(l.some((a) => a.id === 'notepad.exe') && l.length > 1); i++) { await sleep(1000); l = await w.apps(); } // Wine can take a while
  await sleep(2500); ok('lists open apps', l.some((a) => a.id === 'notepad.exe'), l.map((a) => [a.id, a.title])); const n = l.find((a) => a.id === 'notepad.exe'); if (!n) process.exit(1);
  await sleep(1300); ok('sees where its window is', seen.at(-1)?.shown === true && seen.at(-1).width > 100, seen.at(-1)); ok('brings Skydive to the front', (await w.bring(t)).ok); ok('sees it is in front', (await w.look(t)).focused);
  const s = 'Reply to Zoë’s café invite, €20 🎈 & "yes"'; const r = await w.hand(t, s); await sleep(500); const got = text(n.hwnd); ok('types every character, then Enter', r.ok && got === s + '\r\n', got);
  let st = await w.stop(t); ok('stop sends Esc twice outside Skydive’s box, to its own window', st.ok && st.safe); { const d = l.find((x) => x.id === DIALOG); await w.activate(d); await w.stop(t); await sleep(500); ok('and an open dialog survives it, still in front', !!w.w.IsWindow(d.hwnd) && (await w.front()).id === DIALOG); } await w.bring(t); await sleep(800); // it looks twice a second, so let it see this switch before the next
  const f = []; w.on('front', (i) => f.push(i.id)); const o = l.find((x) => x.id !== 'notepad.exe'); if (o) { ok('goes to an app you pick', (await w.activate(o)).ok, (await w.front()).id); await sleep(1300); ok('notices when you switch app', f.length > 0, f); ok('stops typing if another app comes forward', (await w.hand(t, 'secret')).why === 'nobox'); }
  p.kill(); q.kill(); w.close(); say(bad ? bad + ' FAILED' : 'windows native: all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { say('FAIL crashed ' + e.stack.slice(0, 700)); process.exit(1); });
