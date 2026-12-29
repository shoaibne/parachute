// Puts everything the app needs in place after `npm ci`: fonts, the camera runtime, and the Windows part of koffi. Works on a Mac and on Windows.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const V = 'src/ui/vendor/', N = 'node_modules/', M = N + '@mediapipe/tasks-vision/', D = N + '@fontsource-variable/dm-sans/', S = N + '@fontsource/instrument-serif/';
fs.mkdirSync(V + 'wasm', { recursive: true });
fs.writeFileSync(V + 'vision_bundle.mjs', fs.readFileSync(M + 'vision_bundle.mjs', 'utf8').split('\n').filter((l) => !l.includes('sourceMappingURL')).join('\n'));
for (const n of ['vision_wasm_internal', 'vision_wasm_module_internal']) for (const x of ['.js', '.wasm']) fs.copyFileSync(`${M}wasm/${n}${x}`, `${V}wasm/${n}${x}`);
for (const [a, b] of [[M + 'LICENSE', 'mediapipe-LICENSE.txt'], [M + 'NOTICE', 'mediapipe-NOTICE.txt'], [D + 'LICENSE', 'dm-sans-LICENSE.txt'], [S + 'LICENSE', 'instrument-serif-LICENSE.txt'], [D + 'files/dm-sans-latin-wght-normal.woff2', 'dm-sans.woff2'], [S + 'files/instrument-serif-latin-400-normal.woff2', 'instrument-serif.woff2'], [S + 'files/instrument-serif-latin-400-italic.woff2', 'instrument-serif-italic.woff2']]) fs.copyFileSync(a, V + b);
// koffi talks to Windows. npm only installs the part for the computer it runs on, so on a Mac the Windows part is fetched here.
const out = 'build/out/', to = out + 'koffi-win', have = N + '@koromix/koffi-win32-x64', v = JSON.parse(fs.readFileSync(N + 'koffi/package.json', 'utf8')).version;
if (fs.existsSync(have)) { fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(have, to, { recursive: true }); }
else if (!fs.existsSync(to) || JSON.parse(fs.readFileSync(to + '/package.json', 'utf8')).version !== v) {
  fs.mkdirSync(out, { recursive: true }); const f = JSON.parse(execFileSync('npm', ['pack', '--silent', '--json', '--pack-destination', out, `@koromix/koffi-win32-x64@${v}`], { encoding: 'utf8' }))[0].filename;
  fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to); execFileSync('tar', ['xzf', out + path.basename(f), '-C', to, '--strip-components=1']); fs.rmSync(out + path.basename(f));
}
console.log('ready');
