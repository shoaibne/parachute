import { CORNERS, FLOOR, HOW, Dwell, even, fit, predict, reaches, roughly } from './gaze-math.mjs';
import { Eyes } from './eyes.mjs';
const P = window.parachute, $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg', ZS = Object.keys(CORNERS);
const svg = (tag, at) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };
let S = null, over = '', learning = '';

/* ---------- apps, on threads from the corner ---------- */
const ANG = [78, 61, 44, 27, 10].map((a) => a * Math.PI / 180), R = 224, OUT = 250, els = new Map(), going = () => S.running || S.phase === 'stopped';
function fan() {
  const H = innerHeight, ids = new Set(S.apps.map((a) => a.id)), from = going() ? 78 : 10, placed = [], clouds = [];
  for (const [id, e] of els) if (!ids.has(id)) { for (const x of [e.b, e.c, e.g, e.l, e.r]) x.remove(); els.delete(id); }
  for (const a of S.apps) {
    let e = els.get(a.id);
    if (!e) {
      const id = 'g' + Math.random().toString(36).slice(2); e = { b: document.createElement('button'), c: document.createElement('div'), g: svg('linearGradient', { id, gradientUnits: 'userSpaceOnUse' }), l: svg('path', { stroke: `url(#${id})` }), r: svg('path', { class: 'run', pathLength: 1 }) };
      e.g.append(svg('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0 }), svg('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0.75 })); e.b.type = 'button'; e.c.className = 'cloud'; e.b.onclick = (v) => { recentre(v); P.do('app', a.id); }; e.b.onmouseenter = () => { over = a.id; fan(); }; e.b.onmouseleave = () => { over = ''; fan(); };
      if (a.icon) { const i = new Image(); i.src = a.icon; i.alt = ''; e.b.append(i); } else { const t = document.createElement('b'); t.textContent = a.name.slice(0, 1).toUpperCase(); e.b.append(t); }
      els.set(a.id, e); $('fan').append(e.b, e.c); $('lines').append(e.g, e.l, e.r);
    }
    const t = ANG[a.slot], r = a.active ? OUT : R, x = r * Math.cos(t), y = r * Math.sin(t), s = a.active ? 54 : 42, k = (q, w = 0) => [(q * Math.cos(t + w)).toFixed(1), (H - q * Math.sin(t + w)).toFixed(1)]; e.b.className = 'app' + (a.active ? ' front' : ''); e.b.setAttribute('aria-label', 'Go to ' + a.name); Object.assign(e.b.style, { left: x + 'px', bottom: y + 'px', width: s + 'px', height: s + 'px' });
    const end = r - s / 2 - 5, d = `M${k(from).join(' ')}Q${k((from + end) / 2, a.slot < 2 ? -0.07 : 0.07).join(' ')} ${k(end).join(' ')}`, on = a.active && S.running && S.phase === 'working'; for (const p of [e.l, e.r]) p.setAttribute('d', d); e.l.setAttribute('stroke-width', a.active ? 1.5 : 1); e.r.style.display = on ? '' : 'none'; const [x1, y1] = k(from), [x2, y2] = k(end); for (const [n, v] of Object.entries({ x1, y1, x2, y2 })) e.g.setAttribute(n, v);
    const c = cloud(a), dot = !c && (a.badge || a.did); e.b.querySelector('i')?.remove(); if (dot) e.b.append(document.createElement('i')); e.c.hidden = true; if (c) clouds.push({ a, e, c, t, x, y, s });
  }
  for (const { a, e, c, t, x, y, s } of clouds.sort((p, q) => q.c.rank - p.c.rank)) { // the ones that matter most first; one that would overlap becomes a dot
    const sp = document.createElement('span'), h = document.createElement('strong'); h.textContent = c.text; sp.append(h); if (c.more) { const m = document.createElement('em'); m.textContent = c.more; sp.append(m); } e.c.replaceChildren(sp); e.c.hidden = false; e.c.style.zIndex = c.rank;
    const w = e.c.offsetWidth, hh = e.c.offsetHeight, up = t > 0.5, l = up ? Math.max(8, x - (w / 2) * Math.sin(t) ** 3) : x + s / 2 + 9, b = up ? y + s / 2 + 7 : Math.max(6, y - hh / 2), box = [l, b, l + w, b + hh + 9];
    if (c.rank < 3 && placed.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])) { e.c.hidden = true; e.b.append(document.createElement('i')); continue; } placed.push(box); e.c.style.left = l + 'px'; e.c.style.top = H - b - hh + 'px';
  }
}
/** What is going on in an app, only as far as it can really be seen: the window in front, what Skydive writes about itself, a step that finished there, the number on its icon. */
function cloud(a) {
  const fresh = a.badge ? (/^\d+$/.test(a.badge) ? a.badge + ' new' : 'Something new') : '';
  if (over === a.id) return { rank: 4, text: a.name, more: a.did || (a.active && a.title) || fresh || '' };
  if (a.fresh) return { rank: 3, text: a.did, more: '' };
  if (a.active && going()) return { rank: 3, text: a.title || a.name, more: S.phase === 'working' ? S.says : '' };
  return fresh ? { rank: 1, text: fresh, more: '' } : null;
}

/* ---------- corners ---------- */
const ICON = { undo: 'M8.500 5 4 9.500 8.500 14M4.500 9.500H14a5 5 0 0 1 0 10H9', pause: 'M8.500 5.500v13M15.500 5.500v13', resume: 'm8 5.500 10 6.500-10 6.500z', slower: 'm11.500 6-6 6 6 6M18.500 6l-6 6 6 6', faster: 'm12.500 6 6 6-6 6M5.500 6l6 6-6 6', done: 'm5 12.500 4.500 4.500L19 7.500', more: 'M18.500 10a7 7 0 1 0 .3 4M18.800 5.500V10h-4.500' };
const NAME = { undo: 'Undo', pause: 'Pause', resume: 'Resume', slower: 'Go slow', faster: 'Go fast', done: 'It’s done', more: 'Not yet' }, HOME = { undo: 'tl', faster: 'tr', slower: 'bl', more: 'bl', pause: 'br', resume: 'br', done: 'br' };
/** What the corners do right now. A corner that would do nothing isn't there, and none of them ever says yes to a question from Skydive. */
const corners = () => S.phase === 'working' ? { tl: 'undo', tr: 'faster', bl: 'slower', br: 'pause' } : S.phase === 'check' ? { tl: 'undo', bl: 'more', br: 'done' } : S.phase === 'stopped' ? { br: 'resume' } : ['handing', 'next'].includes(S.phase) ? { br: 'pause' } : {};
/** A quarter of a canopy seen from above: three gores and a scalloped hem. */
const quarter = (r) => { const p = (a, q = r) => `${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`, s = Math.PI / 6; return `M${p(0)}` + [0, 1, 2].map((i) => `Q${p((i + 0.5) * s, r * 1.13)} ${p((i + 1) * s)}`).join(''); };
const ribs = [1, 2].map((i) => { const a = i * Math.PI / 6; return `M${40 * Math.cos(a)} ${40 * Math.sin(a)}L${62 * Math.cos(a)} ${62 * Math.sin(a)}`; }).join(''), folds = {}; let now = {}, key = '';
for (const z of ZS) {
  const v = z[0] === 't' ? 'top' : 'bottom', h = z[1] === 'r' ? 'right' : 'left', b = document.createElement('button'); b.type = 'button'; b.className = 'fold off'; b.style[v] = b.style[h] = 0;
  b.innerHTML = `<svg class="art" viewBox="0 0 104 104" aria-hidden="true" style="${v}:0;${h}:0;transform-origin:${h} ${v}"><g transform="translate(${h === 'right' ? 104 : 0} ${v === 'top' ? 0 : 104}) scale(${h === 'right' ? -1 : 1} ${v === 'top' ? 1 : -1})"><path class="fill" d="${quarter(62)}L0 0Z" transform="scale(0)"/><path class="under" d="${quarter(62)}${ribs}"/><path d="${quarter(62)}${ribs}"/></g></svg><svg class="ico" viewBox="0 0 24 24" aria-hidden="true" style="${v}:15px;${h}:15px;transform-origin:${h} ${v}"><path class="under"/><path/></svg><span style="${v}:15px;${h}:92px"></span>`;
  b.onclick = (e) => { recentre(e); fire(z); }; folds[z] = b; $('folds').append(b);
}
function fire(z) { const n = now[z]; if (!n) return; const b = folds[z]; b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 420); P.do('corner', n); }
function show(z, n) { const b = folds[z], on = !!n; b.classList.toggle('off', !on && !b.classList.contains('told')); b.tabIndex = on ? 0 : -1; b.disabled = !on; if (on && b.dataset.n !== n) { b.dataset.n = n; for (const p of b.querySelectorAll('.ico path')) p.setAttribute('d', ICON[n]); b.setAttribute('aria-label', NAME[n]); if (!b.classList.contains('told')) b.querySelector('span').textContent = NAME[n]; } }
function layCorners() {
  if (learning) return; now = corners(); const k = Object.values(now).join(); if (k !== key) { key = k; eyeHold.block(); handHold.block(); fill(); } // new meaning: let go and hold again
  $('folds').hidden = !going(); for (const z of ZS) show(z, now[z]);
}
function fill(zone = '', p = 0) { for (const z of ZS) { const on = z === zone && (learning || !!now[z]), b = folds[z]; b.classList.toggle('on', on); b.classList.toggle('over', on && p > 0.42); b.querySelector('.fill').setAttribute('transform', `scale(${on ? p.toFixed(3) : 0})`); } }
/** Says what happened at the corner it happened in. */
function tell(z, text, tone) { const b = folds[z], s = b.querySelector('span'); clearTimeout(b.t); s.textContent = text; b.classList.add('told'); b.classList.remove('off'); b.classList.toggle('no', tone === 'no'); b.t = setTimeout(() => { b.classList.remove('told', 'no'); s.textContent = NAME[b.dataset.n] ?? ''; if (!now[z]) b.classList.add('off'); }, tone === 'wait' ? 20000 : 3800); }

/* ---------- eyes and finger ---------- */
const eyes = new Eyes($('cam')), eyeHold = new Dwell(), handHold = new Dwell({ tau: 90 }), byEye = () => S.settings.eyes && S.eyes.model, trail = []; let bias = [0, 0];
const only = (m, ok) => ({ ...(m ? { down: m.down } : {}), ...Object.fromEntries(ZS.map((z) => [z, ok?.[z] === false ? -9 : m?.reach?.[z] ?? HOW.usual])) }); // a corner that wasn't reliable while learning is left out
const land = (el, [x, y]) => { el.style.left = 4 + x * 92 + '%'; el.style.top = 5 + y * 90 + '%'; };
eyes.onFrame = (face, hand, t) => {
  if (learning || !S || !going()) return; const pointing = !!hand || handHold.p !== null || handHold.for > 0, F = S.finger, at = hand && (F.model ? predict(F.model, hand) : roughly(hand));
  let d = handHold.step(at || null, t, only(F.model, F.ok)); if (!hand && handHold.lost > 350) handHold.reset();
  if (!pointing) { let g = null; if (byEye() && face) { g = predict(S.eyes.model, face).map((v, i) => v + bias[i]); trail.push({ t, g }); if (trail.length > 24) trail.shift(); } d = eyeHold.step(g, t, only(S.eyes.model, S.eyes.ok)); } else eyeHold.reset(); // a pointing finger wins over a glance
  fill(d.zone && now[d.zone] ? d.zone : '', d.p); $('tip').hidden = !(pointing && d.at); if (pointing && d.at) land($('tip'), d.at.map((v) => Math.min(1.03, Math.max(-0.03, v)))); if (d.fire) fire(d.fire);
};
let failed = 0; eyes.onError = (m) => { failed = performance.now(); fill(); $('tip').hidden = true; if (!learning) tell('br', m, 'no'); };
/** You look at what you click. So a click on Parachute quietly corrects any drift since your eyes were learned. x and y are in this window. */
function recentre({ clientX, clientY, isTrusted = true }) {
  const l = trail.filter((p) => performance.now() - p.t < 450); if (!isTrusted || !eyes.on || l.length < 5) return; const to = [(clientX / innerWidth - 0.04) / 0.92, (clientY / innerHeight - 0.05) / 0.9], off = to.map((v, i) => v - l.reduce((a, p) => a + p.g[i], 0) / l.length);
  if (off.every((v) => Math.abs(v) < 0.35)) bias = bias.map((v, i) => Math.min(0.16, Math.max(-0.16, v + off[i] * 0.5)));
}
async function camera() { // the camera is on only while a list is under way, or while Parachute is learning
  const face = learning ? learning === 'eyes' : !!byEye(), hand = learning ? learning === 'hands' : !!S.settings.hands, want = !!learning || ((face || hand) && going());
  if (eyes.on && (!want || eyes.useFace !== face || eyes.useHand !== hand)) { eyes.stop(); fill(); $('tip').hidden = true; }
  if (!want || learning) failed = 0; // after a problem, wait a while before trying the camera again, so it is said once and not over and over
  if (want && !eyes.on && !eyes.starting && !(failed && performance.now() - failed < 60000)) { eyes.useFace = face; eyes.useHand = hand; eyes.pace = learning ? 45 : 70; eyeHold.reset(); handHold.reset(); trail.length = 0; bias = [0, 0]; await eyes.start(); if (!learning && !(going() && (byEye() || S.settings.hands))) eyes.stop(); }
}

/* ---------- learning your eyes or finger ---------- */
const wait = (ms) => new Promise((r) => setTimeout(r, ms)); let stopped = false;
{ const r = (a, q) => `${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`, s = Math.PI / 4; $('mark').innerHTML = `<svg viewBox="-32 -32 64 64"><path d="M${r(0, 27)}${[...Array(8).keys()].map((i) => `Q${r((i + 0.5) * s, 32)} ${r((i + 1) * s, 27)}`).join('')}${[...Array(8).keys()].map((i) => `M${r(i * s, 8)}L${r(i * s, 27)}`).join('')}"/></svg>`; }
function say(h, p, ...buttons) { $('say').hidden = false; $('mark').hidden = true; $('cue').textContent = ''; $('quit').hidden = true; $('say').children[0].textContent = h; $('say').children[1].textContent = p; return new Promise((r) => { $('say').children[2].replaceChildren(...buttons.map(([t, cls, v]) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = t; b.onclick = () => r(v); return b; })); }); }
const TEXT = {
  eyes: { h: 'Follow it with your eyes', p: 'Sit as you normally do and watch the orange dot. It takes about half a minute.', lost: 'I can’t see your eyes yet', now: 'Now look at the lit corner', use: 'Look at a corner for two seconds to use it.', off: 'your eyes', tip: 'Try facing a light, with the camera at eye level.' },
  hands: { h: 'Point at it', p: 'Lift one hand where the camera can see it, and point at the orange dot with your index finger.', lost: 'I can’t see you pointing yet', now: 'Now point at the lit corner', use: 'Point at a corner for two seconds to use it.', off: 'your finger', tip: 'Try more light, with your whole hand in view and your other fingers folded.' }
};
/** Places to learn from. For the eyes that includes the things next to the corners, so that reading Parachute or glancing at an app isn't taken for a corner. */
const STOPS = { eyes: [[0.5, 0.5], [0, 0], [0.8, 0.03], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0.14, 0.8], [0, 1], [0.5, 0]], hands: [[0.5, 0.5], [0, 0], [1, 0], [1, 1], [0, 1]] };
async function gather(what, at, n, first) { // move there, let you settle, then learn
  const T = TEXT[what], m = $('mark'); m.hidden = false; $('say').hidden = true; m.classList.remove('take'); land(m, at); await wait(first ? 500 : what === 'eyes' ? 1050 : 1250); if (stopped) return []; m.classList.add('take');
  let got = await eyes.collect(what, n, 2600); for (let i = 0; got.length < n * 0.6 && i < 4 && !stopped && eyes.on; i++) { $('cue').textContent = T.lost; got = await eyes.collect(what, n, 2600); } $('cue').textContent = ''; return got;
}
/** One corner lights up and works as it will in real use. */
async function tryCorner(what, model, z, ms) {
  const T = TEXT[what], d = new Dwell(what === 'eyes' ? {} : { tau: 90 }), seen = [], end = performance.now() + ms; $('mark').hidden = true; $('cue').textContent = T.now; for (const k of ZS) show(k, k === z ? Object.keys(HOME).find((n) => HOME[n] === k) : ''); folds[z].classList.add('on'); let hit = false;
  while (!hit && performance.now() < end && !stopped && eyes.on) { await eyes.collect('none', 1, 60); const x = what === 'eyes' ? eyes.face : eyes.hand, r = d.step(x ? predict(model, x) : null, performance.now(), { down: model.down, [z]: HOW.usual + 0.04 }); if (x) seen.push(x); fill(z, r.zone === z ? r.p : 0); folds[z].classList.add('on'); hit = r.fire === z; }
  if (hit) { folds[z].classList.add('hit'); await wait(420); } folds[z].classList.remove('hit'); fill(); for (const k of ZS) show(k, ''); $('cue').textContent = ''; return { hit, seen: seen.slice(-34) };
}
async function learn(what) {
  const T = TEXT[what]; learning = what; stopped = false; $('setup').hidden = false; $('folds').hidden = false; $('fan').hidden = true; $('lines').style.display = 'none'; for (const z of ZS) show(z, ''); P.do('hover', true); let out = null;
  try {
    for (;;) {
      if (!(await say(T.h, T.p, ['Not now', 'quiet', 0], ['Start', 'main', 1]))) return; stopped = false;
      say('One moment', 'Starting your camera.'); await camera(); const X = [], Y = [], looks = []; let m = null; const ok = {}; $('say').hidden = true; $('quit').hidden = false;
      const teach = () => { m = fit(X, Y, { floor: FLOOR[what], plus: what === 'eyes' }) || m; };
      for (const [i, p] of STOPS[what].entries()) { if (stopped || !eyes.on) break; const got = await gather(what, p, what === 'eyes' ? 14 : 12, !i); if (got.length < 7) { X.length = 0; break; } for (const x of got) { X.push(x); Y.push(p); } looks.push({ zone: ZS.find((z) => CORNERS[z].join() === p.join()) ?? '', learned: true, xs: got }); }
      if (X.length && !stopped) teach();
      if (m) for (const z of ['br', 'tl', 'bl', 'tr']) for (let go = 0; go < 2 && !ok[z] && !stopped && eyes.on; go++) {
        const mid = await gather(what, [0.5, 0.5], 8); if (mid.length) looks.push({ zone: '', xs: mid }); const r = await tryCorner(what, m, z, go ? 5500 : 7000); ok[z] = r.hit; if (r.seen.length > 11) looks.push({ zone: z, xs: r.seen.slice(-22) });
        if (!r.hit && r.seen.length > 11) { for (const x of r.seen.slice(-20)) { X.push(x); Y.push(CORNERS[z]); } teach(); } // not steady yet: learn from what this corner really looked like, and try again
      }
      if (stopped) return; $('quit').hidden = true; const good = m ? reaches(looks.filter((l) => !l.learned || !l.zone).flatMap((l) => even(l.xs.map((x) => predict(m, x))).map((p) => ({ zone: l.zone, p }))), m.down) : null;
      if (good) { for (const z of ZS) ok[z] = !!ok[z] && good.ok[z]; m.reach = good.reach; } const n = ZS.filter((z) => ok[z]).length, bad = ZS.filter((z) => !ok[z]).map((z) => ({ tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' })[z]);
      if (n >= 2) { eyes.stop(); const again = await say(n === 4 ? 'Ready' : `${['', '', 'Two', 'Three'][n]} corners are ready`, n === 4 ? T.use : `${T.use} The ${bad.join(' and ')} ${bad.length > 1 ? 'weren’t' : 'wasn’t'} steady enough, so ${T.off} won’t use ${bad.length > 1 ? 'them' : 'it'}. You can always click.`, ...(n < 4 ? [['Try again', 'quiet', 0]] : []), ['Done', 'main', 1]); if (!again) continue; out = { model: m, ok }; return; }
      const cam = eyes.on; eyes.stop(); if (!(await say('That wasn’t steady enough', cam ? T.tip : 'Parachute couldn’t use the camera. Check that it’s allowed, and that no other app is using it.', ['Not now', 'quiet', 0], ['Try again', 'main', 1]))) return;
    }
  } finally { eyes.stop(); learning = ''; key = '?'; $('setup').hidden = true; $('mark').hidden = true; $('fan').hidden = false; $('lines').style.display = ''; P.do('hover', false); P.do('calibrated', { what, ...(out || { cancelled: true }) }); draw(S); }
}
$('quit').onclick = () => { stopped = true; };

/* ---------- drawing ---------- */
// Clicks go straight through Parachute, except where the pointer comes to rest on an icon or a corner.
let hot = false, restT; addEventListener('mousemove', (e) => { if (learning) return; const on = !!document.elementFromPoint(e.clientX, e.clientY)?.closest('button:not([disabled])'); if (on === hot) return; hot = on; clearTimeout(restT); restT = setTimeout(() => P.do('hover', hot), on ? 90 : 0); });
function draw(s) { S = s; if (learning) return; fan(); layCorners(); camera(); }
addEventListener('resize', () => S && !learning && fan());
P.on(draw); P.onNote((n) => { if (n.calibrate) return void (!learning && learn(n.calibrate)); if (n.clicked) return recentre({ clientX: n.clicked[0], clientY: n.clicked[1] }); if (n.name && HOME[n.name] && !learning) tell(HOME[n.name], n.text, n.tone); });
P.do('ready').then(draw);
