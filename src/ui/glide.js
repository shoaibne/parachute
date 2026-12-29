import { CORNERS, Dwell, HOW, TRUST, nudge, pause, where } from './gaze-math.mjs';
import { Eyes } from './eyes.mjs';
import { AT, Folds, ZS } from './folds.mjs';
const P = window.parachute, $ = (id) => document.getElementById(id), svg = (tag, at) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };
let S = null; const folds = new Folds($('folds'));

/* ---------- the open apps, on threads from a corner ---------- */
const ANG = [78, 61, 44, 27, 10].map((a) => a * Math.PI / 180), els = new Map();
function fan() {
  const H = innerHeight, W = innerWidth, R = Math.min(268, H * 0.345), OUT = R * 1.105, /* out of reach of the corner itself: looking at an app must not stop Skydive */ apps = S.live ? S.apps : [], ids = new Set(apps.map((a) => a.id)), right = S.side === 'right', placed = [], clouds = [], from = 78, X = (x) => (right ? W - x : x);
  for (const [id, e] of els) if (!ids.has(id)) { for (const x of [e.b, e.c, e.g, e.l, e.r]) x.remove(); els.delete(id); }
  for (const a of apps) {
    let e = els.get(a.id);
    if (!e) {
      const id = 'g' + Math.random().toString(36).slice(2); e = { b: document.createElement('div'), c: document.createElement('div'), g: svg('linearGradient', { id, gradientUnits: 'userSpaceOnUse' }), l: svg('path', { stroke: `url(#${id})` }), r: svg('path', { class: 'run', pathLength: 1 }) };
      e.g.append(svg('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0 }), svg('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0.75 })); e.c.className = 'cloud'; const t = document.createElement('b'); t.textContent = a.name.slice(0, 1).toUpperCase(); e.b.append(t);
      P.do('icon', a.id).then((src) => { if (!src) return; const i = new Image(); i.src = src; i.alt = ''; t.replaceWith(i); }); els.set(a.id, e); $('fan').append(e.b, e.c); $('lines').append(e.g, e.l, e.r);
    }
    const t = ANG[a.slot], r = a.active ? OUT : R, x = r * Math.cos(t), y = r * Math.sin(t), s = a.active ? 54 : 42, k = (q, w = 0) => [X(q * Math.cos(t + w)).toFixed(1), (H - q * Math.sin(t + w)).toFixed(1)]; e.b.className = 'app' + (a.active ? ' front' : '') + (e.b.classList.contains('away') ? ' away' : ''); Object.assign(e.b.style, { left: X(x) + 'px', bottom: y + 'px', width: s + 'px', height: s + 'px' });
    const end = r - s / 2 - 5, d = `M${k(from).join(' ')}Q${k((from + end) / 2, a.slot < 2 ? -0.07 : 0.07).join(' ')} ${k(end).join(' ')}`; for (const p of [e.l, e.r]) p.setAttribute('d', d); e.l.setAttribute('stroke-width', a.active ? 1.5 : 1); e.r.style.display = a.active && S.busy ? '' : 'none'; const [x1, y1] = k(from), [x2, y2] = k(end); for (const [n, v] of Object.entries({ x1, y1, x2, y2 })) e.g.setAttribute(n, v);
    const c = cloud(a); e.b.querySelector('i')?.remove(); e.c.hidden = true; if (c) clouds.push({ a, e, c, t, x, y, s });
  }
  for (const { e, c, t, x, y, s } of clouds.sort((p, q) => q.c.rank - p.c.rank)) { // the ones that matter most first; one that would overlap becomes a dot
    fillCloud(e.c, c.text, c.more); e.c.hidden = false; e.c.style.zIndex = c.rank;
    const w = e.c.offsetWidth, hh = e.c.offsetHeight, up = t > 0.5, l = up ? Math.max(8, x - (w / 2) * Math.sin(t) ** 3) : x + s / 2 + 9, b = up ? y + s / 2 + 7 : Math.max(6, y - hh / 2), box = [l, b, l + w, b + hh + 9];
    if (c.rank < 3 && placed.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])) { e.c.hidden = true; e.b.append(document.createElement('i')); continue; } placed.push(box); e.c.style.left = (right ? W - l - w : l) + 'px'; e.c.style.top = H - b - hh + 'px';
  }
}
function fillCloud(c, text, more = '') { if (!c.firstElementChild) c.innerHTML = '<span><strong></strong><em></em></span>'; const [h, m] = c.firstElementChild.children; if (h.textContent !== text) h.textContent = text; if (m.textContent !== more) m.textContent = more; }
/** What is going on in an app, only as far as it can really be seen: the window in front, what Skydive writes about itself, the number on its icon. */
function cloud(a) {
  if (a.active) return { rank: 3, text: a.title || a.name, more: S.busy ? S.says : '' };
  return a.badge ? { rank: 1, text: /^\d+$/.test(a.badge) ? a.badge + ' new' : 'Something new', more: '' } : null;
}

/* ---------- the task: a canopy seen from above, filling as the work goes on ---------- */
{ const r = (a, q) => `${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`, s = Math.PI / 4, g = (i) => `M0 0L${r(i * s - 1.57, 27)}Q${r((i + 0.5) * s - 1.57, 32)} ${r((i + 1) * s - 1.57, 27)}Z`; for (const c of ['rib', 'gore']) for (let i = 0; i < 8; i++) $('job').firstElementChild.append(svg('path', { class: c, d: g(i) })); for (let i = 0; i < 8; i++) $('job').firstElementChild.append(svg('path', { class: 'rib', d: g(i), style: 'fill:none' })); $('job').firstElementChild.append(svg('circle', { r: 3.4 })); }
function job() {
  const j = S.task, e = $('job'); e.classList.toggle('gone', !j); if (!j) return; e.dataset.side = S.side; e.dataset.state = j.state; fillCloud(e.querySelector('.cloud'), j.text, j.more);
  e.querySelectorAll('.gore').forEach((g, i) => { g.style.opacity = Math.min(1, Math.max(0, j.pct * 8 - i)).toFixed(2); });
}

/* ---------- eyes and finger ---------- */
const eyes = new Eyes($('cam')), eyeHold = new Dwell(), handHold = new Dwell({ tau: 90 }), trail = []; let key = '', used = 0;
const only = (m) => ({ ...(m?.model ? { down: m.model.down } : {}), ...Object.fromEntries(ZS.map((z) => [z, !S.corners.includes(z) || m?.ok?.[z] === false ? -9 : m?.reach?.[z] ?? HOW.usual])) }); // a corner that isn't there, or wasn't reliable during set-up, can't go off
const land = (el, [x, y]) => { el.style.left = 4 + x * 92 + '%'; el.style.top = 5 + y * 90 + '%'; }, bias = () => S.eyes.bias || [0, 0], mean = (l) => [0, 1].map((k) => l.reduce((a, p) => a + p.g[k], 0) / l.length);
eyes.onFrame = (face, hand, t) => {
  if (!S || !S.camera) return; const E = S.eyes, F = S.finger, pointing = F.use && !!F.model && (!!hand || handHold.p !== null || handHold.for > 0), to = pointing && hand ? where(F.model, hand) : null;
  let d = handHold.step(to, t, only(F)); if (!hand && handHold.lost > 350) handHold.reset();
  if (!pointing) { let g = null; if (E.use && E.model && face) { g = where(E.model, face).map((v, i) => v + bias()[i]); trail.push({ t, g }); if (trail.length > 40) trail.shift(); } d = eyeHold.step(g, t, E.use && E.model ? only(E) : { tl: -9, tr: -9, bl: -9, br: -9 }); } else eyeHold.reset(); // a pointing finger wins over a glance
  folds.fill(d.zone, d.p, d.near); eyes.pace = pointing && hand ? 70 : face || !eyes.useFace ? pause(d) : 200; const dot = d.at && (pointing || S.practice); $('tip').hidden = !dot; $('tip').className = pointing ? '' : 'eye'; if (dot) land($('tip'), d.at.map((v) => Math.min(1.03, Math.max(-0.03, v))));
  if (d.fire) { folds.hit(d.fire); if (!pointing && d.began) learnFrom(CORNERS[d.fire], d.began, TRUST(used++)); P.do('corner', AT[d.fire]); }
};
/** Two moments when we know where you were looking: when you click, and when you used a corner. Each moves everything a little towards the truth. */
function learnFrom(to, at, gain) { if (at.every((v, k) => Math.abs(to[k] - v) < 0.35)) { S.eyes.bias = nudge(bias(), at, to, gain); P.do('bias', S.eyes.bias); } }
function clicked(to) { const l = trail.filter((p) => performance.now() - p.t < 460); if (l.length >= 3) learnFrom(to, mean(l), 0.35); }
let failed = 0; eyes.onError = (m) => { failed = performance.now(); folds.fill(); $('tip').hidden = true; folds.tell('br', m, 'no'); };
async function camera() { // on only while the corners are there to be used, and never before you have set something up
  const face = !!(S.eyes.use && S.eyes.model), hand = !!(S.finger.use && S.finger.model), want = S.camera && (face || hand); if (eyes.on && (!want || eyes.useFace !== face || eyes.useHand !== hand)) { eyes.stop(); folds.fill(); $('tip').hidden = true; }
  if (S.sky.shown && !want && (face || hand)) eyes.load(face, hand).catch(() => {}); if (!want) failed = 0; // after a problem, wait a while before trying the camera again, so it is said once and not over and over
  if (want && !eyes.on && !eyes.starting && !(failed && performance.now() - failed < 60000)) { eyes.useFace = face; eyes.useHand = hand; eyes.pace = 70; eyeHold.reset(); handHold.reset(); trail.length = used = 0; await eyes.start(); if (!S.camera) eyes.stop(); }
}

/* ---------- drawing ---------- */
function draw(s) { S = s; const k = s.corners.join(); if (k !== key) { key = k; eyeHold.block(); handHold.block(); folds.fill(); } folds.show(s.corners); folds.name(s.hello); fan(); job(); camera(); } // corners that change must be let go and held again
/** The pointer is near something we drew: get out of its way, so you (and Skydive) can see what is underneath. */
let last = [-999, -999]; function near([x, y]) { last = [x, y]; for (const e of document.querySelectorAll('.app,.cloud,#job>svg,.fold:not(.on):not(.told)')) { const b = e.getBoundingClientRect(), m = e.classList.contains('fold') ? 26 : 34; e.classList.toggle('away', b.width > 0 && x > b.left - m && x < b.right + m && y > b.top - m && y < b.bottom + m); } for (const e of document.querySelectorAll('.fold.on.away,.fold.told.away')) e.classList.remove('away'); }
addEventListener('resize', () => S && fan());
P.on((s) => { draw(s); near(last); }); P.onNote((n) => { if (n.near) near(n.near); else if (n.click) clicked([(n.click[0] / innerWidth - 0.04) / 0.92, (n.click[1] / innerHeight - 0.05) / 0.9]); else if (n.z) folds.tell(n.z, n.text, n.tone); });
P.do('ready').then(draw);
