// Uji ujung-ke-ujung: sesi L1 penuh di desktop + HP, layar Jelajah, mode kelas.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const OUT = new URL('./shots/', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
const URL_ = process.argv[2] || 'file://' + new URL('../dist/CardioType3D.html', import.meta.url).pathname;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitIdle(p) { await p.waitForFunction(() => { const s = window.__ct.SES(); return !s || s.done || (!s.busy && document.querySelector('#word')); }, null, { timeout: 20000 }); }
async function state(p) { return p.evaluate(() => { const s = window.__ct.SES(); if (!s || s.done) return { done: true }; const it = s.items[s.cur.idx]; return { r: s.rounds[s.rIdx], name: it.name, lang: it.lang, id: it.t.id, idx: s.cur.idx, attempt: it.attempts[s.rounds[s.rIdx]] }; }); }

async function playSession(p, tag, { mobile = false, shotsAt = {} } = {}) {
  const taken = new Set(); let step = 0;
  for (let guard = 0; guard < 200; guard++) {
    await waitIdle(p);
    const s = await state(p); if (s.done) break;
    const key = `r${s.r}`;
    const type = async txt => { if (mobile) { for (const ch of txt) await p.evaluate(c => window.__ct.handleKey(c), ch); } else await p.keyboard.type(txt, { delay: 5 }); };
    if (s.r < 3) {
      const half = Math.ceil(s.name.length / 2);
      await type(s.name.slice(0, half));
      if (step === 1) { await type('q'); } // satu salah ketik
      if (!taken.has(key) && shotsAt[key]) { taken.add(key); await sleep(250); await p.screenshot({ path: OUT + `${tag}_${key}.png` }); }
      await type(s.name.slice(half));
    } else {
      // ronde 3: soal ke-2 salah sekali (lalu benar saat diulang), soal ke-3 pakai petunjuk, sisanya benar
      if (step % 6 === 2 && s.attempt === 1) await type('salah');
      else if (step % 6 === 3) { await p.click('#hintBtn'); await sleep(100); await type(s.name.slice(1)); }
      else await type(s.name);
      if (!taken.has(key) && shotsAt[key]) { taken.add(key); await sleep(200); await p.screenshot({ path: OUT + `${tag}_${key}.png` }); }
      if (step % 6 === 3) { const cur = await p.evaluate(() => window.__ct.SES().cur.typed); if (cur !== s.name) { await p.evaluate(n => { window.__ct.SES().cur.typed = n; }, s.name); } }
      if (mobile) await p.evaluate(() => window.__ct.handleKey('\n')); else await p.keyboard.press('Enter');
      if (step % 6 === 2 && s.attempt === 1) { await sleep(400); if (!taken.has('wrong')) { taken.add('wrong'); await p.screenshot({ path: OUT + `${tag}_r3wrong.png` }); } }
    }
    step++;
  }
  await p.waitForSelector('.results', { timeout: 20000 });
}

async function run(tag, ctxOpts, mobile) {
  const ctx = await b.newContext(ctxOpts); const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`${tag} pageerror: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${tag} console ${m.type()}: ${m.text()}`); });
  await p.goto(URL_); await p.waitForFunction('window.__ready', null, { timeout: 60000 }); await sleep(600);
  await p.screenshot({ path: OUT + `${tag}_home.png` });
  await p.click('[data-play="L1"]'); await sleep(1600);
  await playSession(p, tag, { mobile, shotsAt: { r1: 1, r2: 1, r3: 1 } });
  await sleep(300); await p.screenshot({ path: OUT + `${tag}_results.png`, fullPage: false });
  const res = await p.evaluate(() => ({ score: window.__ct.SES().result.score, grade: window.__ct.SES().result.gr.g, cards: Object.keys(window.__ct.DB().cards).length, hist: window.__ct.DB().history.length }));
  console.log(tag, 'hasil', JSON.stringify(res));
  // Jelajah L4 + pilih RCA
  await p.click('#homeBtn2'); await sleep(300);
  await p.click('[data-atlas="L4"]'); await sleep(900);
  await p.click('.tlist button[data-t="a_coronaria_dextra"]'); await sleep(900);
  await p.screenshot({ path: OUT + `${tag}_atlas.png` });
  // L6 kuis: tangkapan target arteri subklavia kiri di ronde 1
  await p.click('#atlasBack'); await sleep(300);
  await p.click('[data-play="L6"]'); await sleep(1700);
  for (let i = 0; i < 12; i++) { const s = await state(p); if (s.id === 'a_subclavia_sinistra') break; await p.evaluate(n => { for (const c of n) window.__ct.handleKey(c); }, s.name); await sleep(700); }
  await sleep(700); await p.screenshot({ path: OUT + `${tag}_L6_subclavia.png` });
  await ctx.close();
}

await run('desk', { viewport: { width: 1366, height: 820 } }, false);
await run('mob', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, true);

// mode kelas: dua "mahasiswa" dengan kode yang sama harus mendapat urutan yang sama
const orders = [];
for (const nim of ['111', '222']) {
  const ctx = await b.newContext({ viewport: { width: 1200, height: 800 } }); const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`kelas pageerror: ${e.message}`));
  await p.goto(URL_); await p.waitForFunction('window.__ready', null, { timeout: 60000 });
  await p.click('#btnClass'); await p.fill('#ccode', 'CT-L3-LA-ABC12'); await p.fill('#cname', 'Uji ' + nim); await p.fill('#cnim', nim); await p.click('#cstart');
  await sleep(1600);
  orders.push(await p.evaluate(() => window.__ct.SES().items.map(i => i.t.id).join(',') + '|' + window.__ct.SES().queue.join(',') + '|' + window.__ct.SES().cur.idx + '|' + window.__ct.SES().items[0].lang));
  if (nim === '111') await p.screenshot({ path: OUT + 'kelas_r1.png' });
  await ctx.close();
}
console.log('kelas sama urutan:', orders[0] === orders[1], orders[0]);
await b.close();
console.log(errors.length ? 'GALAT:\n' + errors.join('\n') : 'tanpa galat konsol');
