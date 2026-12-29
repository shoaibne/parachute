// The maths behind looking or pointing at a corner. No camera and no page, so it can be tested on its own.
export const CORNERS = { tl: [0, 0], tr: [1, 0], bl: [0, 1], br: [1, 1] };
const mean = (l) => l.reduce((a, v) => a + v, 0) / l.length, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function solve(A, B) { // Gaussian elimination, several right-hand sides
  const n = A.length, M = A.map((r, i) => [...r, ...B[i]]), w = M[0].length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c]; if (Math.abs(d) < 1e-12) return null;
    for (let k = c; k < w; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let k = c; k < w; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r) => r.slice(n));
}
/** Learns how one person's looks (or pointing) land on the screen: numbers in, a place out (0–1 across, 0–1 down).
 *  floor: the least each number is taken to vary. Something that barely moved while learning can't swing the answer later.
 *  plus: the last two numbers are where the head is, in screen widths. They move the answer one for one, which is simply geometry, so sitting back or leaning over is allowed for without having to be learned. */
export function fit(X, Y, { floor = [], plus = false, lambda = 0.02 } = {}) {
  const cut = plus ? X[0].length - 2 : X[0].length, n = X.length, T = X.map((x, r) => [0, 1].map((k) => Y[r][k] - (plus ? x[cut + k] : 0))), F = X.map((x) => x.slice(0, cut)), d = cut;
  const mu = Array.from({ length: d }, (_, i) => mean(F.map((x) => x[i]))), s = mu.map((m, i) => Math.max(Math.sqrt(mean(F.map((x) => (x[i] - m) ** 2))), floor[i] ?? 1e-4)), Z = F.map((x) => [1, ...x.map((v, i) => (v - mu[i]) / s[i])]);
  const A = Array.from({ length: d + 1 }, (_, i) => Array.from({ length: d + 1 }, (_, j) => Z.reduce((a, z) => a + z[i] * z[j], 0) / n + (i === j && i ? lambda : 0)));
  const B = Array.from({ length: d + 1 }, (_, i) => [0, 1].map((k) => Z.reduce((a, z, r) => a + z[i] * T[r][k], 0) / n)), W = solve(A, B); if (!W || !W.flat().every(Number.isFinite)) return null;
  // Noisy pictures pull every guess towards the middle. Compare the average guess at each place with the place, and stretch back out.
  const m = { v: 2, mean: mu, s, W, plus }, at = new Map(); X.forEach((x, i) => { const k = Y[i].join(), g = at.get(k) || at.set(k, { y: Y[i], p: [] }).get(k); g.p.push(predict(m, x)); });
  const D = [...at.values()].map((g) => ({ y: g.y, p: [0, 1].map((k) => mean(g.p.map((p) => p[k]))) }));
  m.out = [0, 1].map((k) => { const a = mean(D.map((g) => g.p[k])), b = mean(D.map((g) => g.y[k])), v = D.reduce((t, g) => t + (g.p[k] - a) ** 2, 0), c = D.reduce((t, g) => t + (g.p[k] - a) * (g.y[k] - b), 0); return [clamp(v > 1e-9 ? c / v : 1, 1, 2), a, b]; });
  // Which direction is steadier, across or down? Distances count for less in the shakier one.
  const off = [0, 1].map((k) => Math.sqrt(mean(X.map((x, i) => (predict(m, x)[k] - Y[i][k]) ** 2))) || 1e-3); m.down = clamp(off[0] / off[1], 0.35, 1); return m;
}
export function predict(m, x) { const d = m.mean.length, z = [1, ...m.mean.map((u, i) => (x[i] - u) / m.s[i])]; return [0, 1].map((k) => { const p = z.reduce((a, v, i) => a + v * m.W[i][k], 0) + (m.plus ? x[d + k] : 0), o = m.out?.[k]; return o ? o[2] + (p - o[1]) * o[0] : p; }); }
/** How far a point is from a corner, in screen widths. Past the corner counts as in it. `down`: how much a step down counts next to a step across. */
export const far = (z, [x, y], down = 0.6) => Math.hypot(Math.max(0, z[1] === 'l' ? x : 1 - x), Math.max(0, z[0] === 't' ? y : 1 - y) * down);
/** Measured on simulated eyes: these keep long looks beside a corner from setting it off, without making the corner hard to hold. */
export const HOW = { near: 0.25, min: 0.1, max: 0.18, stick: 0.04, usual: 0.24 };
/** The corner a point falls in. `held` is the one we are already in: it is a little stickier, to stop flicker at its edge. */
export function zoneAt(p, reach = {}, held = '') { for (const z of Object.keys(CORNERS)) if (far(z, p, reach.down) < (reach[z] ?? HOW.usual) + (z === held ? HOW.stick : 0)) return z; return ''; }
/** How close to each corner this person's looks have to land: a little beyond where their own looks at it fall, and well short of their looks at everything else.
 *  A corner they can't tell from the things next to it is left out. looks: [{ zone, p }], zone '' = somewhere else. */
export function reaches(looks, down) {
  const q = (l, f) => { const s = [...l].sort((a, b) => a - b); return s[clamp(Math.round(f * (s.length - 1)), 0, s.length - 1)]; }, reach = down ? { down } : {}, ok = {};
  for (const z of Object.keys(CORNERS)) {
    const own = looks.filter((l) => l.zone === z).map((l) => far(z, l.p, down)), rest = looks.filter((l) => l.zone !== z).map((l) => far(z, l.p, down)); if (own.length < 5 || rest.length < 5) { ok[z] = false; reach[z] = HOW.usual; continue; }
    const a = q(own, 0.9), b = q(rest, 0.05); ok[z] = b > a; reach[z] = clamp(a + (b - a) * HOW.near, HOW.min, HOW.max);
  }
  return { reach, ok };
}
/** Evens out a run of looks at one place, the way real use does. */
export const even = (l, n = 4) => l.map((_, i) => l.slice(Math.max(0, i - n + 1), i + 1)).filter((w) => w.length === Math.min(n, l.length)).map((w) => [0, 1].map((k) => mean(w.map((p) => p[k]))));
/** Smooth, then wait: a corner fires once per visit, after you have held it for its full time. */
export class Dwell {
  constructor({ hold = 2000, tau = 140, blink = 350, slip = 260 } = {}) { Object.assign(this, { hold, tau, blink, slip }); this.reset(); }
  reset() { this.p = null; this.zone = ''; this.for = 0; this.fired = false; this.t = 0; this.out = 0; this.lost = 0; }
  /** The corners now mean something else: whatever is being held must be let go and held again. */
  block() { this.for = 0; this.fired = true; }
  step(point, t, reach) {
    const dt = this.t ? Math.min(500, t - this.t) : 0; this.t = t; const so = (at) => ({ zone: this.zone, p: this.fired ? 0 : Math.min(1, this.for / this.hold), fire: '', ...(at ? { at } : {}) });
    if (!point) { this.p = null; this.lost += dt; if (this.lost > this.blink) { this.zone = ''; this.for = 0; this.fired = false; } return so(); } // a blink is forgiven, looking away is not
    this.lost = 0; const a = this.p ? 1 - Math.exp(-dt / this.tau) : 1; this.p = this.p ? this.p.map((v, i) => v + (point[i] - v) * a) : point;
    const z = zoneAt(this.p, reach, this.zone); if (!z && this.zone && (this.out += dt) < this.slip) return so(this.p); if (z) this.out = 0; // a tiny slip is forgiven too
    if (z !== this.zone) { this.zone = z; this.for = 0; this.fired = false; } else this.for += dt;
    const r = so(this.p); if (z && !this.fired && this.for >= this.hold) { this.fired = true; r.fire = z; } return r;
  }
}
/** An outstretched index finger, as four numbers: where its tip is and which way it points. null for any other hand.
 *  The other fingers have to be folded, so resting, typing and waving hands do nothing. The picture is mirrored, so your right is the screen's right. */
export function pointer(hand, world, aspect = 16 / 9) {
  if (!hand || hand.length < 21) return null; const w = world?.length >= 21 ? world : hand.map((p) => ({ x: p.x * aspect, y: p.y, z: (p.z || 0) * aspect })), d = (a, b) => Math.hypot(w[a].x - w[b].x, w[a].y - w[b].y, w[a].z - w[b].z);
  const straight = (a) => d(a, a + 3) / (d(a, a + 1) + d(a + 1, a + 2) + d(a + 2, a + 3) || 1), size = Math.hypot((hand[0].x - hand[9].x) * aspect, hand[0].y - hand[9].y); if (size < 0.035) return null; // too far away to read
  if (straight(5) < 0.9 || straight(9) > 0.9 || straight(13) > 0.86 || straight(17) > 0.9 || straight(5) - straight(13) < 0.1) return null;
  const l = d(5, 8) || 1, f = [1 - hand[8].x, hand[8].y, -(w[8].x - w[5].x) / l, (w[8].y - w[5].y) / l]; return f.every(Number.isFinite) ? f : null;
}
/** Before you have set your finger up: move the fingertip towards a corner of what the camera sees. */
export const roughly = (f) => [(f[0] - 0.16) / 0.68, (f[1] - 0.12) / 0.62];
/** The least each number is taken to vary, in the order features() and pointer() give them. */
export const FLOOR = { eyes: [0.012, 0.012, 0.012, 0.012, 0.04, 0.05, 0.05], hands: [0.02, 0.02, 0.08, 0.08] };
