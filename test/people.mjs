// Made-up people in front of a 13-inch laptop, so the corners can be tested on many "users" at once. The geometry is that of a real eye: a 12 mm eyeball
// in a 30 mm opening, a head that turns too, and a camera above the screen. `use` is the same person coming back later: sitting elsewhere, turning the head more or less, in other light.
import { CORNERS, Dwell, HOW, TRUST, even, learn, nudge, pause, reaches, stops, where } from '../src/ui/gaze-math.mjs';
export const rng = (seed) => { let s = seed; const u = () => ((s = (s * 16807) % 2147483647) / 2147483647); return { u: (a = 0, b = 1) => a + (b - a) * u(), n: (sd = 1, m = 0) => m + sd * Math.sqrt(-2 * Math.log(u() + 1e-9)) * Math.cos(6.283 * u()) }; };
const clip = (v, a, b) => Math.min(b, Math.max(a, v)), R = Math.PI / 180, W = 28.6, H = 17.9, ZS = Object.keys(CORNERS), mean = (l) => l.reduce((a, v) => a + v, 0) / l.length;
export function person(seed, { noise = 1 } = {}) {
  const r = rng(seed), P = { D: clip(r.n(6, 55), 42, 72), hx: r.n(2.5), hy: r.n(2.5, -2), k: [5, -5].map((k) => (k + r.n(1.2)) * R), c: [0, 1, 2, 3].map(() => r.n(0.02)), beta: r.u(0.55, 1), dc: r.u(3, 7), noise: r.u(0.004, 0.011) * noise, hn: r.u(0.3, 0.8) * R, o0: r.u(0.24, 0.34), o1: r.u(0.25, 0.6), share: r.u(0, 0.7), fov: r.u(0.5, 1), rest: r.n(4) * R, nod: r.n(5) * R, gain: r.u(0.85, 1.1), fix: r.u(0.4, 1.1) * R };
  const later = { dx: r.n(3.5), dy: r.n(2), dD: r.n(5), turn: r.n(3) * R, tip: r.n(2.5) * R, share: clip(P.share + r.n(0.25), 0, 0.9), c: [r.n(0.007), r.n(0.007)] }, now = { dx: 0, dy: 0, dD: 0, turn: 0, tip: 0, share: P.share, c: [0, 0] }; let e = [0, 0, 0, 0];
  const look = ([x, y], use = false, head = [0, 0], fix = [0, 0]) => {
    const L = use ? later : now, D = P.D + L.dD, hx = P.hx + L.dx + r.n(0.15) + head[0] * 9, hy = P.hy + L.dy + r.n(0.15) + head[1] * 6, gx = Math.atan(((x - 0.5) * W - hx) / D) + fix[0] + r.n(0.15 * R), gy = Math.atan((y * H + 0.6 - hy) / D) + fix[1] + r.n(0.2 * R), yaw = L.share * gx + P.rest + L.turn + head[0], pit = L.share * 0.7 * gy + P.nod + L.tip + head[1];
    e = e.map((v) => 0.45 * v + r.n(P.noise) * 0.9); const eye = (i) => [P.gain * (12 * Math.sin(gx + P.k[i]) - P.dc * Math.sin(yaw)) / (30 * Math.cos(yaw)) + P.c[i] + L.c[0], P.beta * (12 * Math.sin(gy) - P.dc * Math.sin(pit)) / 30 + P.c[2 + i] + L.c[1]], a = eye(0), b = eye(1);
    return [a[0] + e[0], a[1] + e[1] * 0.9, b[0] + e[2], b[1] + e[3] * 0.9, P.o0 - P.o1 * (gy - pit) + r.n(0.012), yaw + r.n(P.hn), pit + r.n(P.hn), hx / W, hy / H, D * P.fov / W];
  };
  return { look, r, fixation: () => [r.n(P.fix), r.n(P.fix)] };
}
/** The set-up, as the app does it: circle your head at the middle, follow the dot, then try each corner. */
export function setUp(p, { circle = true, side = 'right' } = {}) {
  const runs = [], looks = [], ok = {}; if (circle) { const f = p.fixation(), a = p.r.u(5, 12) * R; runs.push({ at: [0.5, 0.5], xs: Array.from({ length: 72 }, (_, i) => p.look([0.5, 0.5], false, [a * Math.cos(6.283 * i / 72), 0.8 * a * Math.sin(6.283 * i / 72)], f)) }); }
  for (const at of stops('eyes', side)) { const f = p.fixation(), xs = Array.from({ length: 14 }, () => p.look(at, false, [0, 0], f)); runs.push({ at, xs }); if (!ZS.some((z) => CORNERS[z].join() === at.join())) looks.push({ zone: '', xs }); }
  let m = learn(runs, 'eyes');
  for (const z of ['br', 'tl', 'bl', 'tr']) for (let go = 0; go < 2 && !ok[z]; go++) { const f0 = p.fixation(), f = p.fixation(), d = new Dwell(), seen = []; looks.push({ zone: '', xs: Array.from({ length: 8 }, () => p.look([0.5, 0.5], false, [0, 0], f0)) }); for (let t = 45; t < 6000 && !ok[z]; t += 45) { const x = p.look(CORNERS[z], false, [0, 0], f); seen.push(x); ok[z] = d.step(where(m, x), t, { down: m.down, [z]: HOW.usual + 0.04 }).fire === z; } looks.push({ zone: z, xs: seen.slice(-22) }); runs.push({ at: CORNERS[z], xs: seen.slice(-22) }); m = learn(runs, 'eyes') || m; }
  const g = reaches(looks.flatMap((l) => even(l.xs.map((x) => where(m, x))).map((q) => ({ zone: l.zone, p: q }))), m.down), reach = { ...g.reach }; for (const z of ZS) { ok[z] = ok[z] && g.ok[z]; if (!ok[z]) reach[z] = -9; } return { m, ok, reach, bias: [0, 0] };
}
export const at = (l, x) => where(l.m, x).map((v, k) => v + l.bias[k]);
/** Looks at one place for a while. Which corner goes off, if any? With `glow`, someone who wants a corner sees it glow without filling, and looks a little past it. */
export function hold(p, l, to, { use = true, ms = 5000, glow = false, d = new Dwell() } = {}) { // give it a Dwell to carry on from the look before
  let f = p.fixation(), aim = [...to]; const t0 = d.t, z = ZS.find((q) => CORNERS[q].join() === to.join());
  for (let t = 70, k = 0, gap = 70; t < ms; t += gap) { if (glow && z && t - k > 550) { k = t; f = p.fixation(); if (d.zone !== z) aim = aim.map((v, i) => clip(v + (CORNERS[z][i] ? 0.06 : -0.06), -0.22, 1.22)); } const r = d.step(at(l, p.look(aim, use, [0, 0], f)), t0 + t, l.reach); gap = pause(r); if (r.fire) return r; }
  return { fire: '' };
}
/** What the app learns from a corner that went off, rightly or not. */
export const learnFrom = (l, r, n) => { if (r.fire && r.began?.every((v, k) => Math.abs(CORNERS[r.fire][k] - v) < 0.35)) l.bias = nudge(l.bias, r.began, CORNERS[r.fire], TRUST(n)); };
export const click = (p, l, gain) => { const to = [p.r.u(0.05, 0.95), p.r.u(0.05, 0.95)], f = p.fixation(), q = Array.from({ length: 6 }, () => at(l, p.look(to, true, [0, 0], f))); l.bias = nudge(l.bias, [0, 1].map((k) => mean(q.map((v) => v[k]))), to, gain); };
