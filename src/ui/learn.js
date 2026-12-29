// Set-up: learns how your looks, or your pointing finger, land on this screen. Nothing it sees is kept, only the numbers it worked out.
import { CORNERS, Dwell, HOW, even, learn, reaches, stops, where } from './gaze-math.mjs';
import { CM, Eyes } from './eyes.mjs';
import { Folds, PLACE, ZS } from './folds.mjs';
const P = window.parachute, $ = (id) => document.getElementById(id), wait = (ms) => new Promise((r) => setTimeout(r, ms)), eyes = new Eyes($('cam')), folds = new Folds($('folds')); let stopped = false, S = null;
const TEXT = {
  eyes: { h: 'Set up your eyes', p: 'Sit the way you usually do. You’ll look at a dot, then try each corner. It takes about a minute.', circle: 'Keep looking at the dot, and circle your head slowly', more: 'As if you’re drawing a circle with your nose', lost: 'I can’t see your eyes just now', now: 'Now look at the lit corner', use: 'Look at a corner for two seconds to use it.', tip: 'Try facing a light, with the camera at eye level.', none: 'I can’t see your face yet', closer: 'Come a little closer', back: 'Sit back a little', middle: 'Move into the middle', light: 'A little more light on your face would help', good: 'That’s good' },
  hands: { h: 'Set up your finger', p: 'Hold one hand up beside your shoulder and point at the screen. You’ll point at a dot, then try each corner.', circle: 'Keep pointing at the dot, and move your hand around a little', more: 'Small circles are enough', lost: 'Lift your hand a little, so the camera can see it', now: 'Now point at the lit corner', use: 'Point at a corner for two seconds to use it.', tip: 'Try more light, with your hand up beside your shoulder and your other fingers folded.', none: 'Hold one hand up, beside your shoulder', point: 'Point with your index finger, and fold the others', up: 'A little higher', down: 'A little lower', side: 'Move your hand towards the middle', good: 'That’s good' }
};
const land = (el, [x, y]) => { el.style.left = 4 + x * 92 + '%'; el.style.top = 5 + y * 90 + '%'; }, cue = (t = '', low = false) => { $('cue').textContent = t; $('cue').classList.toggle('low', low); };
{ const r = (a, q) => `${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`, s = Math.PI / 4; $('mark').innerHTML = `<svg viewBox="-32 -32 64 64"><path d="M${r(0, 27)}${[...Array(8).keys()].map((i) => `Q${r((i + 0.5) * s, 32)} ${r((i + 1) * s, 27)}`).join('')}${[...Array(8).keys()].map((i) => `M${r(i * s, 8)}L${r(i * s, 27)}`).join('')}"/></svg>`;
  $('ring').firstElementChild.innerHTML = [...Array(12).keys()].map((i) => { const a = (i * 30 - 11) * Math.PI / 180, b = (i * 30 + 11) * Math.PI / 180; return `<path d="M${r(a, 92)}A92 92 0 0 1 ${r(b, 92)}"/>`; }).join(''); }
function say(h, p, ...buttons) { clear(); $('say').hidden = false; $('foot').hidden = buttons.length > 0; $('say').children[0].textContent = h; $('say').children[1].textContent = p; return new Promise((r) => { $('say').children[2].replaceChildren(...buttons.map(([t, cls, v]) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = t; b.onclick = () => r(v); return b; })); $('say').querySelector('.main')?.focus(); }); }
function clear() { $('say').hidden = $('mark').hidden = $('ring').hidden = $('tip').hidden = $('skip').hidden = true; $('foot').hidden = false; $('port').classList.add('gone'); folds.show([]); folds.fill(); cue(); }

/** 1. You see yourself and are told what would help, until it is good for a moment. */
async function place(what) {
  const T = TEXT[what], port = $('port'); clear(); eyes.guide = true; port.classList.toggle('wide', what === 'hands'); port.classList.remove('gone'); let since = 0, skip = false; const t0 = performance.now(); $('skip').onclick = () => { skip = true; };
  while (!stopped && eyes.on && !skip) {
    const h = eyes.hint(what), t = performance.now(); port.classList.toggle('good', !h); cue(h ? T[h] : T.good); $('spot').hidden = !(what === 'hands' && eyes.hand); if (what === 'hands' && eyes.hand) { const w = $('cam').clientWidth, d = (w - port.clientWidth) / 2; $('spot').style.left = eyes.hand[0] * w - d + 'px'; $('spot').style.top = eyes.hand[1] * port.clientHeight + 'px'; }
    if (h) since = 0; else if (!since) since = t; else if (t - since > 1300) break; if (t - t0 > 9000 && h && h !== 'none') $('skip').hidden = false; await wait(90);
  } eyes.guide = false; $('spot').hidden = true; clear(); return !stopped && eyes.on;
}
/** 2. One dot, while your head (or hand) moves around it. This teaches what stays the same when you move, and is why it still works when you sit differently tomorrow. */
async function circle(what) {
  const T = TEXT[what], xs = [], lit = new Set(), far = what === 'eyes' ? 0.055 : 0.022, of = (x) => (what === 'eyes' ? [-x[5], x[6]] : [x[0], x[1]]), lo = [9, 9], hi = [-9, -9], paths = $('ring').firstElementChild.children; let p = null; for (const q of paths) q.classList.remove('lit'); $('ring').hidden = $('mark').hidden = false; $('mark').classList.add('take'); land($('mark'), [0.5, 0.5]); cue(T.circle);
  const t0 = performance.now(); let n = 0; while (!stopped && eyes.on && lit.size < 11 && performance.now() - t0 < 15000) {
    const [x] = await eyes.collect(what, 1, 700); if (!x) { cue(T.lost); continue; } if (n++ % 2 === 0 || xs.length < 60) xs.push(x);
    p = p ? of(x).map((v, k) => (v + p[k]) / 2) : of(x); for (const k of [0, 1]) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } // the middle of your circle becomes clear as you draw it, wherever you began
    const d = p.map((v, k) => v - (lo[k] + hi[k]) / 2); if (Math.hypot(...d) > far) { const a = Math.atan2(d[1], d[0]) / (Math.PI / 6), i = Math.round(a); for (const k of [i, a > i ? i + 1 : i - 1]) { const m = ((k % 12) + 12) % 12; lit.add(m); paths[m].classList.add('lit'); } }
    cue(performance.now() - t0 > 6500 && lit.size < 6 ? T.more : T.circle);
  } await wait(250); $('ring').hidden = true; cue(); return { at: [0.5, 0.5], xs: xs.slice(-140), lit: lit.size };
}
/** 3. Follow the dot. */
async function gather(what, at, n, first) {
  const T = TEXT[what], m = $('mark'); m.hidden = false; m.classList.remove('take'); land(m, at); await wait(first ? 500 : what === 'eyes' ? 1000 : 1200); if (stopped) return []; m.classList.add('take');
  let got = await eyes.collect(what, n, 2400); for (let i = 0; got.length < n * 0.6 && i < 4 && !stopped && eyes.on; i++) { cue(T.lost, true); got = await eyes.collect(what, n, 2400); } cue(); return got;
}
/** 4. One corner lights up and works as it will in real use. */
async function tryCorner(what, model, z, ms) {
  const T = TEXT[what], d = new Dwell(what === 'eyes' ? {} : { tau: 90 }), seen = [], end = performance.now() + ms, tip = $('tip'); $('mark').hidden = true; cue(T.now, true); folds.show([z]); folds.fill(z, 0); let hit = false;
  while (!hit && performance.now() < end && !stopped && eyes.on) { await eyes.collect('none', 1, 60); const x = what === 'eyes' ? eyes.face : eyes.hand, r = d.step(x ? where(model, x) : null, performance.now(), { down: model.down, tl: -9, tr: -9, bl: -9, br: -9, [z]: HOW.usual + 0.04 }); if (x) seen.push(x); tip.hidden = !(what === 'hands' && r.at); if (r.at) land(tip, r.at.map((v) => Math.min(1.03, Math.max(-0.03, v)))); folds.fill(z, r.zone === z ? r.p : 0); hit = r.fire === z; }
  tip.hidden = true; if (hit) { folds.hit(z); await wait(420); } folds.fill(); folds.show([]); cue(); return { hit, seen: seen.slice(-34) };
}
async function setUp(what) {
  const T = TEXT[what];
  for (;;) {
    stopped = false; if (!(await say(T.h, T.p, ['Not now', 'quiet', 0], ['Start', 'main', 1]))) return null;
    say('One moment', 'Starting your camera.'); eyes.useFace = what === 'eyes'; eyes.useHand = what === 'hands'; eyes.pace = 45; await eyes.start(); let m = null; const runs = [], looks = [], ok = {}, tries = {};
    if (await place(what)) {
      runs.push(await circle(what)); for (const [i, at] of stops(what, S.side).entries()) { if (stopped || !eyes.on) break; const xs = await gather(what, at, what === 'eyes' ? 14 : 12, !i); if (xs.length < 6) { runs.length = 0; break; } runs.push({ at, xs }); if (!ZS.some((z) => CORNERS[z].join() === at.join())) looks.push({ zone: '', xs }); }
      if (runs.length && !stopped) m = learn(runs.filter((r) => r.xs.length > 5), what);
      if (m) for (const z of ['br', 'tl', 'bl', 'tr']) for (let go = 0; go < 2 && !ok[z] && !stopped && eyes.on; go++) {
        const mid = await gather(what, [0.5, 0.5], 8); if (mid.length) looks.push({ zone: '', xs: mid }); const r = await tryCorner(what, m, z, go ? 5500 : 7000); ok[z] = r.hit; if (r.seen.length < 12) continue; const xs = r.seen.slice(-22); looks.push({ zone: z, xs }); tries[z] = xs;
        runs.push({ at: CORNERS[z], xs }); m = learn(runs.filter((q) => q.xs.length > 5), what) || m; // every try teaches it a little more
      }
    }
    const cam = eyes.on; eyes.stop(); if (stopped) return null;
    if (m) {
      const g = reaches(looks.flatMap((l) => even(l.xs.map((x) => where(m, x))).map((p) => ({ zone: l.zone, p }))), m.down); for (const z of ZS) ok[z] = !!ok[z] && g.ok[z]; const good = ZS.filter((z) => ok[z]), bad = ZS.filter((z) => !ok[z]).map((z) => PLACE[z]);
      const off = good.map((z) => { const l = tries[z].map((x) => where(m, x)), c = [0, 1].map((k) => l.reduce((a, p) => a + p[k], 0) / l.length); return Math.hypot((c[0] - CORNERS[z][0]) * innerWidth, (c[1] - CORNERS[z][1]) * innerHeight) * CM; }), miss = off.length ? off.reduce((a, v) => a + v, 0) / off.length : 9;
      if (good.length >= 2) { const again = !(await say(good.length === 4 ? 'All four corners work' : `${['', '', 'Two', 'Three'][good.length]} corners work`, good.length === 4 ? `${T.use} If it only glows, ${what === 'eyes' ? 'look' : 'point'} a little past it. You land within about ${Math.max(0.5, miss).toFixed(1)} cm.` : `The ${bad.join(' and ')} ${bad.length > 1 ? 'weren’t' : 'wasn’t'} steady enough, so ${bad.length > 1 ? 'they’re' : 'it’s'} left out. ${T.tip}`, ['Do it again', 'quiet', 0], ['Done', 'main', 1])); if (again) continue; return { model: m, ok, reach: g.reach, miss }; }
    }
    if (!(await say('That wasn’t steady enough', cam ? T.tip : 'Parachute couldn’t use the camera. Check that it’s allowed, and that no other app is using it.', ['Not now', 'quiet', 0], ['Try again', 'main', 1]))) return null;
  }
}
/** Three seconds: one look at one dot, for when it feels a little off. */
async function lineUp() {
  say('One moment', 'Starting your camera.'); eyes.useFace = true; eyes.useHand = false; eyes.pace = 45; await eyes.start(); clear(); if (!eyes.on) return null; cue('Look at the dot', true); const xs = await gather('eyes', [0.5, 0.5], 20, true); eyes.stop(); if (xs.length < 10 || stopped) return null;
  const l = xs.slice(4).map((x) => where(S.eyes.model, x)), b = [0, 1].map((k) => Math.min(0.2, Math.max(-0.2, 0.8 * (0.5 - l.reduce((a, p) => a + p[k], 0) / l.length)))); $('mark').hidden = true; cue('Lined up', true); await wait(900); return { bias: b };
}
const stop = () => { stopped = true; if (!$('say').hidden || !eyes.on) P.do('learned', { cancelled: true }); }; $('quit').onclick = stop; addEventListener('keydown', (e) => { if (e.key === 'Escape') stop(); }); // main.js minds Esc too, in case this page is busy
eyes.onError = () => {};
P.do('ready').then(async (s) => { S = s; const { what, quick } = s.learning || {}; if (!what) return; let out = null; try { out = quick && s.eyes.model ? await lineUp() : await setUp(what); } catch (e) { console.error('set-up', e.message); } finally { eyes.stop(); } P.do('learned', { what, ...(out || { cancelled: true }) }); });
