// Build: satu berkas HTML luring + paket web (PWA) + paket desktop Python.
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const NM = fs.existsSync(path.join(ROOT, 'node_modules')) ? path.join(ROOT, 'node_modules') : path.join(ROOT, '..', 'node_modules');
const DIST = path.join(ROOT, 'dist');
const PKG = path.join(DIST, 'CardioType3D');
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(PKG, 'web', 'icons'), { recursive: true });
fs.mkdirSync(path.join(PKG, 'data'), { recursive: true });

const js = (await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/main.js')], bundle: true, minify: true, format: 'iife', write: false,
  target: ['es2020', 'safari15'], loader: { '.json': 'json' }, legalComments: 'none',
  nodePaths: [NM],
})).outputFiles[0].text;

const font = w => fs.readFileSync(path.join(NM, '@fontsource/atkinson-hyperlegible/files', `atkinson-hyperlegible-latin-${w}-normal.woff2`)).toString('base64');
const css = `@font-face{font-family:'Atkinson Hyperlegible';font-weight:400;font-display:swap;src:url(data:font/woff2;base64,${font(400)}) format('woff2')}
@font-face{font-family:'Atkinson Hyperlegible';font-weight:700;font-display:swap;src:url(data:font/woff2;base64,${font(700)}) format('woff2')}
` + (await esbuild.transform(fs.readFileSync(path.join(ROOT, 'src/style.css'), 'utf8'), { loader: 'css', minify: true })).code;
const glb = fs.readFileSync(path.join(ROOT, 'assets/cardio.glb')).toString('base64');

const iconB64 = () => fs.readFileSync(path.join(PKG, 'web', 'icons', 'icon-192.png')).toString('base64');
const page = web => `<!DOCTYPE html>
<html lang="id"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
<meta name="theme-color" content="#0f1115">
<meta name="description" content="Kuis ketik anatomi 3D jantung dan pembuluh darah: Indonesia, Inggris, Latin.">
<meta name="apple-mobile-web-app-capable" content="yes">
${web ? '<link rel="manifest" href="manifest.webmanifest">\n<link rel="apple-touch-icon" href="icons/icon-192.png">' : '<script>window.__NO_SW=true</script>'}
<link rel="icon" type="image/png" href="data:image/png;base64,${iconB64()}">
<title>CardioType 3D — Kuis Ketik Anatomi Jantung</title>
<style>${css}</style>
</head><body>
<noscript>Aktifkan JavaScript untuk menjalankan CardioType 3D.</noscript>
<script>window.__GLB_B64="${glb}";</script>
<script>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body></html>`;

execFileSync('python3', [path.join(ROOT, 'tools/icons.py'), path.join(PKG, 'web', 'icons')], { stdio: 'inherit' });
const html = page(false);
fs.writeFileSync(path.join(DIST, 'CardioType3D.html'), html);
fs.writeFileSync(path.join(PKG, 'web', 'index.html'), page(true));

const manifest = {
  name: 'CardioType 3D — Kuis Ketik Anatomi Jantung', short_name: 'CardioType 3D', lang: 'id',
  start_url: './index.html', scope: './', display: 'standalone', orientation: 'any',
  background_color: '#0f1115', theme_color: '#0f1115',
  icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
};
fs.writeFileSync(path.join(PKG, 'web', 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));
const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/terms.json'))).version + '-' + Date.now().toString(36);
fs.writeFileSync(path.join(PKG, 'web', 'sw.js'), `// cache luring CardioType 3D
const C='cardiotype3d-${ver}';
const FILES=['./','./index.html','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{const cp=res.clone();caches.open(C).then(c=>c.put(e.request,cp));return res;}).catch(()=>caches.match('./index.html'))))});
`);
fs.copyFileSync(path.join(ROOT, 'data/terms.json'), path.join(PKG, 'data/terms.json'));
fs.copyFileSync(path.join(ROOT, 'assets/cardio.glb'), path.join(PKG, 'data/cardio.glb'));
for (const f of ['cardiotype3d.py', 'README.md', 'LICENSE-ASSETS.txt']) fs.copyFileSync(path.join(ROOT, 'py', f), path.join(PKG, f));
fs.copyFileSync(path.join(DIST, 'CardioType3D.html'), path.join(PKG, 'CardioType3D.html'));
console.log('HTML', (html.length / 1e6).toFixed(2), 'MB · JS', (js.length / 1e6).toFixed(2), 'MB · GLB b64', (glb.length / 1e6).toFixed(2), 'MB');
