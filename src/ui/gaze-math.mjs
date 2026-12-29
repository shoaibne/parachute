// The maths behind looking or pointing at a corner. No camera and no page, so it can be tested on its own.
export const CORNERS = { tl: [0, 0], tr: [1, 0], bl: [0, 1], br: [1, 1] };
/** The dots to follow during set-up. For the eyes that includes what sits near the corners (the open apps, the task, a notification), so that reading those isn't taken for a corner. */
export const stops = (what, side) => (what === 'hands' ? [[0.5, 0.5], [0, 0], [1, 0], [1, 1], [0, 1]] : [[0.5, 0.5], [0, 0], [0.8, 0.03], [1, 0], [1, side === 'right' ? 0.42 : 0.5], [1, 1], [0.5, 1], [side === 'right' ? 0.86 : 0.14, 0.8], [0, 1], [0, side === 'right' ? 0.5 : 0.42], [0.5, 0]]);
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
const CAM = [0.5, -0.03]; // where the camera sits, in screens: top centre
/** What each kind of number list holds. `d`: how many numbers say where you look or point. `head`: whether three more follow, for where your head is (2) and how far away (1), in screen widths.
 *  `min`: the least each number is taken to shake, so that one which barely moved while learning can't swing the answer later. */
export const KIND = { eyes: { d: 7, head: true, min: [0.004, 0.006, 0.004, 0.006, 0.02, 0.012, 0.012] }, hands: { d: 4, head: false, min: [0.006, 0.006, 0.05, 0.05] } };
/** Learns how one person's looks (or pointing) land on the screen. runs: [{ at: [x, y], xs: [numbers, one list per picture] }], places 0-1 across and down.
 *  Where the head is counts as plain geometry, so leaning over or sitting back is allowed for without being learned. A number that shakes a lot in this camera is trusted less. */
export function learn(runs, kind) {
  const { d, head, min } = KIND[kind], D0 = head ? mean(runs.flatMap((r) => r.xs.map((x) => x[d + 2]))) : 1, rows = [], jit = Array(d).fill(0); let nj = 0;
  for (const { at, xs } of runs) {
    for (let i = 1; i < xs.length; i++) { nj++; for (let k = 0; k < d; k++) jit[k] += (xs[i][k] - xs[i - 1][k]) ** 2 / 2; }
    for (let i = 0; i < xs.length; i += 4) { const c = xs.slice(i, i + 4); if (i && c.length < 4) break; const x = c[0].map((_, k) => mean(c.map((q) => q[k]))); rows.push({ x, w: c.length, t: [0, 1].map((k) => (head ? ((at[k] - CAM[k] - x[d + k]) * D0) / x[d + 2] : at[k])) }); }
  }
  if (rows.length < 5 || !nj) return null; const all = rows.reduce((a, r) => a + r.w, 0), avg = (f) => rows.reduce((a, r) => a + r.w * f(r), 0) / all, mu = Array.from({ length: d }, (_, k) => avg((r) => r.x[k])), my = [0, 1].map((k) => avg((r) => r.t[k]));
  const A = mu.map((_, i) => mu.map((_, j) => avg((r) => (r.x[i] - mu[i]) * (r.x[j] - mu[j])) + (i === j ? Math.max(Math.sqrt(jit[i] / nj), min[i]) ** 2 : 0))), W = solve(A, mu.map((_, i) => [0, 1].map((k) => avg((r) => (r.x[i] - mu[i]) * (r.t[k] - my[k]))))); if (!W || !W.flat().every(Number.isFinite)) return null;
  // Shaky pictures pull every guess towards the middle. Compare the average guess at each place with the place, and stretch back out.
  const m = { v: 3, kind, mu, my, W, D0 }, places = new Map(); for (const { at, xs } of runs) { const k = at.join(), g = places.get(k) || places.set(k, { y: at, p: [] }).get(k); for (const x of xs) g.p.push(where(m, x)); }
  const P = [...places.values()].map((g) => ({ y: g.y, p: [0, 1].map((k) => mean(g.p.map((p) => p[k]))) })); m.out = [0, 1].map((k) => { const a = mean(P.map((g) => g.p[k])), b = mean(P.map((g) => g.y[k])), v = P.reduce((t, g) => t + (g.p[k] - a) ** 2, 0), c = P.reduce((t, g) => t + (g.p[k] - a) * (g.y[k] - b), 0); return [clamp(v > 1e-9 ? c / v : 1, 1, 1.6), a, b]; });
  // Which direction is steadier, across or down? Distances count for less in the shakier one.
  const off = [0, 1].map((k) => Math.sqrt(mean(runs.flatMap(({ at, xs }) => xs.map((x) => (where(m, x)[k] - at[k]) ** 2)))) || 1e-3); m.down = clamp(off[0] / off[1], 0.35, 1); return m;
}
/** The place on the screen one list of numbers stands for. */
export function where(m, x) { const { d, head } = KIND[m.kind], far = head ? x[d + 2] / m.D0 : 1; return [0, 1].map((k) => { let a = m.my[k]; for (let i = 0; i < d; i++) a += (x[i] - m.mu[i]) * m.W[i][k]; const p = head ? CAM[k] + x[d + k] + a * far : a, o = m.out?.[k]; return o ? o[2] + (p - o[1]) * o[0] : p; }); }
/** Small corrections while you use it: a look we know the target of moves everything a little. `gain`: how much of the difference to believe. The first ones after you sit down say the most. */
export const TRUST = (n) => [0.5, 0.3, 0.2][Math.min(n, 2)];
export const nudge = (bias, at, to, gain) => bias.map((v, k) => clamp(v + (to[k] - at[k]) * gain, -0.2, 0.2));
/** How far a point is from a corner, in screen widths. Past the corner counts as in it. `down`: how much a step down counts next to a step across. */
export const far = (z, [x, y], down = 0.6) => Math.hypot(Math.max(0, z[1] === 'l' ? x : 1 - x), Math.max(0, z[0] === 't' ? y : 1 - y) * down);
/** Measured on simulated eyes: these keep long looks beside a corner from setting it off, without making the corner hard to hold. `glow`: how far around it a corner already shows that you are getting close. */
export const HOW = { near: 0.25, min: 0.11, max: 0.18, stick: 0.04, usual: 0.24, glow: 0.2, jump: 0.12 };
/** The corner a point falls in. `held` is the one we are already in: it is a little stickier, to stop flicker at its edge. */
export function zoneAt(p, reach = {}, held = '') { for (const z of Object.keys(CORNERS)) if (far(z, p, reach.down) < (reach[z] ?? HOW.usual) + (z === held ? HOW.stick : 0)) return z; return ''; }
/** The corner a point is getting close to, and how close: 0 at the edge of its glow, 1 where it starts to fill. If your looks land a little short today, you see it glow and look a bit further. */
export function nearing(p, reach = {}) { let best = ['', 0]; for (const z of Object.keys(CORNERS)) { const r = reach[z] ?? HOW.usual, c = r > 0 ? Math.min(1, 1 - (far(z, p, reach.down) - r) / HOW.glow) : 0; if (c > best[1]) best = [z, c]; } return best; }
/** How long to wait between two pictures, in ms: short near a corner, longer elsewhere, so the computer's strength is left to Skydive. */
export const pause = (r) => (r.zone || r.near?.[1] > 0 ? 70 : 130);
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
  reset() { this.p = null; this.zone = ''; this.for = 0; this.fired = false; this.t = 0; this.out = 0; this.lost = 0; this.close = ''; this.came = []; }
  /** The corners now mean something else: whatever is being held must be let go and held again. */
  block() { this.for = 0; this.fired = true; }
  step(point, t, reach = {}) {
    const dt = this.t ? Math.min(500, t - this.t) : 0; this.t = t; const so = (at) => ({ zone: this.zone, p: this.fired ? 0 : Math.min(1, this.for / this.hold), fire: '', ...(at ? { at, near: this.near } : {}) });
    if (!point) { this.p = null; this.lost += dt; if (this.lost > this.blink) { this.zone = this.close = ''; this.for = 0; this.fired = false; } return so(); } // a blink is forgiven, looking away is not
    this.lost = 0; const a = this.p ? 1 - Math.exp(-dt / this.tau) : 1; this.p = this.p ? this.p.map((v, i) => v + (point[i] - v) * a) : point;
    this.near = nearing(this.p, reach); // how this look began, before you may have corrected it, tells where your looks land today. A jump means a new look: what you did near the corner before is not about the corner
    if (this.near[0] !== this.close) { this.close = this.near[0]; this.came = []; } else if (this.came.length && Math.hypot(...[0, 1].map((k) => (this.p[k] - mean(this.came.map((q) => q[k]))) * (k ? reach.down ?? 0.6 : 1))) > HOW.jump) this.came = []; if (this.close && this.came.length < 14) this.came.push(point);
    const z = zoneAt(this.p, reach, this.zone); if (!z && this.zone && (this.out += dt) < this.slip) return so(this.p); if (z) this.out = 0; // a tiny slip is forgiven too
    if (z !== this.zone) { this.zone = z; this.for = 0; this.fired = false; } else this.for += dt;
    const r = so(this.p); if (z && !this.fired && this.for >= this.hold) { this.fired = true; r.fire = z; const l = this.came.slice(2); if (l.length > 3) r.began = [0, 1].map((k) => mean(l.map((q) => q[k]))); } return r;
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
