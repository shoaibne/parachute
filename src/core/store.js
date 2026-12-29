'use strict';
const fs = require('fs'), path = require('path');
/** One small JSON file, written whole and swapped into place so a crash can't leave half a list. */
class Store {
  constructor(file, defaults) {
    this.file = file; this.data = structuredClone(defaults);
    let raw; try { raw = fs.readFileSync(file, 'utf8'); } catch { return; }
    try { const d = JSON.parse(raw); if (!d || typeof d !== 'object' || Array.isArray(d)) throw 0; for (const k of Object.keys(defaults)) if (d[k] !== undefined && typeof d[k] === typeof defaults[k]) this.data[k] = defaults[k] && typeof defaults[k] === 'object' && !Array.isArray(defaults[k]) ? { ...defaults[k], ...d[k] } : d[k]; }
    catch { try { fs.renameSync(file, file + '.unreadable'); } catch {} }
  }
  set(k, v) { this.data[k] = v; clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 150); }
  flush() { clearTimeout(this.t); try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data, null, 1), { mode: 0o600 }); fs.renameSync(this.file + '.tmp', this.file); return true; } catch { return false; } }
}
module.exports = { Store };
