import { FaceLandmarker, FilesetResolver, HandLandmarker } from './vendor/vision_bundle.mjs';
import { pointer } from './gaze-math.mjs';
const CM = 0.0215; // about how wide one point of a screen is, in centimetres
/** Turns the front camera into a short list of numbers about where your eyes, head and finger point.
 *  Each picture is read, turned into those numbers and dropped. Nothing is saved or sent. */
export class Eyes {
  constructor(video) { Object.assign(this, { v: video, on: false, pace: 45, useFace: true, useHand: false, face: null, hand: null, n: 0, want: null, onFrame: () => {}, onError: () => {} }); }
  async start() {
    if (this.on || this.starting) return; this.starting = true;
    try {
      const files = await FilesetResolver.forVisionTasks('vendor/wasm'), base = (f) => ({ baseOptions: { modelAssetPath: f, delegate: 'CPU' }, runningMode: 'VIDEO' });
      if (this.useHand) this.hm ??= await HandLandmarker.createFromOptions(files, { ...base('hand_landmarker.task'), numHands: 1, minHandDetectionConfidence: 0.6 });
      if (this.useFace) this.lm ??= await FaceLandmarker.createFromOptions(files, { ...base('face_landmarker.task'), numFaces: 1, outputFacialTransformationMatrixes: true });
      this.s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }, audio: false });
      this.s.getVideoTracks()[0].onended = () => { this.stop(); this.onError('The camera was disconnected'); };
      this.v.srcObject = this.s; await Promise.race([this.v.play(), new Promise((_, no) => setTimeout(() => no(Error('no picture')), 8000))]); this.on = true; this.fresh = performance.now(); this.loop();
    } catch (e) { this.stop(); this.onError('Parachute couldn’t use the camera'); console.error('camera', e.message); } finally { this.starting = false; }
  }
  stop() { this.on = false; this.face = this.hand = null; clearTimeout(this.t); this.s?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); this.s = null; this.v.srcObject = null; }
  loop() {
    if (!this.on) return; const t0 = performance.now(), seen = this.v.getVideoPlaybackQuality().totalVideoFrames; // the video's clock keeps going when the pictures stop, so count pictures
    if (this.v.readyState >= 2 && seen !== this.last) {
      this.last = seen; this.fresh = t0; this.tries = 0; this.n++; const { videoWidth: w, videoHeight: h } = this.v;
      try {
        this.face = this.useFace && this.lm ? features(this.lm.detectForVideo(this.v, t0), innerWidth * CM, innerHeight * CM) : null;
        if (!this.useHand) this.hand = null; else if (this.hm && (!this.useFace || this.hand || this.n % 2)) { const r = this.hm.detectForVideo(this.v, t0); this.hand = pointer(r.landmarks?.[0], r.worldLandmarks?.[0], w / h); }
      } catch (e) { console.error('camera', e.message); }
      this.onFrame(this.face, this.hand, t0); this.want?.();
    } else if (t0 - this.fresh > 4000) { // the pictures stopped, for example after the computer slept: start the camera afresh, and say so if that doesn't help
      this.stop(); this.tries = (this.tries || 0) + 1; if (this.tries < 3) this.start(); else { this.tries = 0; this.onError('The camera stopped sending pictures'); } return;
    }
    this.t = setTimeout(() => this.loop(), Math.max(4, this.pace - (performance.now() - t0)));
  }
  /** The next n looks ('eyes') or points ('hands'), or however many came in time. */
  collect(what, n, ms) { return new Promise((r) => { const out = [], end = () => { this.want = null; clearTimeout(t); r(out); }, t = setTimeout(end, ms); this.want = () => { const x = what === 'eyes' ? this.face : this.hand; if (x) out.push(x); if (out.length >= n) end(); }; }); }
}
/** Where each iris sits in its eye, how open the eyes are, which way the head faces, and where the head is (in screen widths and heights). null for a blink or no face. */
export function features(r, wide, high) {
  const f = r?.faceLandmarks?.[0], m = r?.facialTransformationMatrixes?.[0]?.data; if (!f || f.length < 478 || !m) return null;
  const eye = (a, b, up, low, iris) => { const ux = f[b].x - f[a].x, uy = f[b].y - f[a].y, w2 = ux * ux + uy * uy, cx = f[iris].x - (f[a].x + f[b].x) / 2, cy = f[iris].y - (f[a].y + f[b].y) / 2, open = Math.hypot(f[up].x - f[low].x, f[up].y - f[low].y) / Math.sqrt(w2); return [(cx * ux + cy * uy) / w2, (cy * ux - cx * uy) / w2, open]; };
  const [rx, ry, ro] = eye(33, 133, 159, 145, 468), [lx, ly, lo] = eye(362, 263, 386, 374, 473); if (ro < 0.12 && lo < 0.12) return null;
  const x = [rx, ry, lx, ly, (ro + lo) / 2, Math.atan2(m[8], m[10]), Math.asin(Math.max(-1, Math.min(1, -m[9]))), -m[12] / wide, -m[13] / high]; return x.every(Number.isFinite) ? x : null;
}
