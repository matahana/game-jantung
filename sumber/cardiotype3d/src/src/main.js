import DATA from '../data/terms.json';
import {
  LANGS, LANG_LABEL, norm, sameChar, judge, maskFirstLetters, roundPoints, finalScore, grade,
  leitner, dayStr, addDays, seedFrom, rng, shuffle, makeClassCode, parseClassCode, csvEscape,
} from './core.js';
import { Stage } from './scene.js';

const APP_VERSION = '0.1.0';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, d = 1) => Number(x).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });

const TERMS = DATA.terms;
const LEVELS = DATA.levels;
const T = Object.fromEntries(TERMS.map(t => [t.id, t]));
const NODE2TERM = {}; for (const t of TERMS) for (const n of t.nodes) NODE2TERM[n] = t.id;
const LANG_NAME = { id: 'Indonesia', en: 'Inggris', la: 'Latin', mix: 'Campur', any: 'Bebas' };
const ROUND_NAME = { 1: 'salin', 2: 'huruf awal', 3: 'dari ingatan' };

// ---------------- penyimpanan ----------------
const KEY = 'cardiotype3d.v1';
const DEFAULT = {
  settings: { lang: 'id', font: 1, sound: true, theme: 'dark', cb: false, near: true, kb: 'auto', minis: true },
  levels: {}, cards: {}, streak: { last: '', count: 0 }, history: [], student: { name: '', nim: '' },
};
let DB = load();
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) return { ...structuredClone(DEFAULT), ...s, settings: { ...DEFAULT.settings, ...(s.settings || {}) } }; } catch (e) { /* storage tidak tersedia */ }
  return structuredClone(DEFAULT);
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { /* abaikan */ } }
const S = () => DB.settings;

// ---------------- suara ----------------
let AC = null;
function beep(freq, dur, type = 'sine', vol = 0.06, when = 0) {
  if (!S().sound) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = AC.currentTime + when, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(AC.destination); o.start(t0); o.stop(t0 + dur + 0.02);
  } catch (e) { /* tanpa audio */ }
}
const snd = {
  tick: () => beep(1250, 0.025, 'triangle', 0.025),
  err: () => beep(150, 0.12, 'square', 0.04),
  ok: () => { beep(660, 0.09, 'sine', 0.06); beep(990, 0.14, 'sine', 0.05, 0.08); },
  near: () => beep(520, 0.15, 'triangle', 0.05),
  round: () => { beep(523, 0.1); beep(659, 0.1, 'sine', 0.06, 0.1); beep(784, 0.18, 'sine', 0.06, 0.2); },
};

// ---------------- kerangka UI ----------------
document.body.innerHTML = `
<div id="app" class="scr-home">
  <header id="top">
    <button class="brand" id="homeBtn" title="Beranda"><span class="logo">♥</span> <span class="bname">CardioType</span> <b>3D</b></button>
    <div id="topInfo"></div>
    <div class="top-actions">
      <button id="btnFont" class="icon" title="Ukuran huruf">Aa</button>
      <button id="btnSound" class="icon" title="Suara"></button>
      <button id="btnSettings" class="icon" title="Pengaturan">⚙</button>
    </div>
  </header>
  <main id="main">
    <section id="stageWrap">
      <div id="stage"></div>
      <div class="mini" id="mini0"></div><div class="mini" id="mini1"></div>
      <div id="stageNote"></div>
      <div id="loading">Memuat model 3D…</div>
    </section>
    <section id="panel"></section>
  </main>
  <div id="overlay" hidden></div>
  <div id="dlg" hidden></div>
  <div id="toast" hidden></div>
  <input id="sysInput" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" aria-label="Ketik jawaban">
</div>`;

const app = $('#app'), panel = $('#panel');
const stage = new Stage($('#stage'));
stage.onPick = name => onPick(name);
const nodeCat = {}; for (const t of TERMS) for (const n of t.nodes) nodeCat[n] = t.cat;
for (const [n, c] of Object.entries({
  VH_M_left_cardiac_atrium: 'chamber', VH_M_right_cardiac_atrium: 'chamber', VH_M_heart_right_ventricle: 'chamber', VH_M_heart_left_ventricle: 'chamber',
})) nodeCat[n] = c;

function applySettings() {
  const s = S();
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.style.setProperty('--fs', [0.92, 1, 1.12, 1.25][s.font] || 1);
  $('#btnSound').textContent = s.sound ? '🔊' : '🔈';
  $('#btnSound').setAttribute('aria-pressed', s.sound);
  stage.setTheme(s.theme === 'dark'); stage.setTargetColor(s.cb);
}
$('#btnFont').onclick = () => { S().font = (S().font + 1) % 4; save(); applySettings(); };
$('#btnSound').onclick = () => { S().sound = !S().sound; save(); applySettings(); };
$('#btnSettings').onclick = () => openSettings();
$('#homeBtn').onclick = async () => { if (SES && !SES.done && !(await ask('Keluar dari sesi ini? Kemajuan sesi tidak disimpan.', 'Keluar'))) return; goHome(); };

function toast(msg, ms = 2200) {
  const el = $('#toast'); el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), ms);
}
function setScreen(name) { app.className = 'scr-' + name; requestAnimationFrame(() => stage.resize()); }
function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Disalin ke papan klip'); }
  catch (e) { showText('Salin teks', 'salin.txt', text); }
}
/** dialog konfirmasi di dalam aplikasi (window.confirm diblokir di sebagian penampil) */
function ask(msg, okLabel = 'Ya') {
  return new Promise(res => {
    dialog(`<p style="font-size:1.05em;line-height:1.5">${esc(msg)}</p><div class="row"><button class="btn primary" id="askOk">${esc(okLabel)}</button><button class="btn ghost" id="askNo">Batal</button></div>`, d => {
      $('#askOk', d).onclick = () => { closeDialog(); res(true); };
      $('#askNo', d).onclick = () => { closeDialog(); res(false); };
    });
  });
}
/** tampilkan teks ekspor: bisa diunduh, disalin, atau diseleksi manual */
function showText(title, name, text, type = 'text/plain') {
  dialog(`<h2>${esc(title)}</h2><textarea class="exp" readonly>${esc(text)}</textarea>
    <div class="row"><button class="btn primary" id="expDl">Unduh ${esc(name.split('.').pop().toUpperCase())}</button><button class="btn" id="expCp">Salin</button><button class="btn ghost" data-close>Tutup</button></div>
    <p class="muted small">Bila tombol Unduh tidak bekerja di penampil ini, pakai Salin lalu tempel ke Excel, WhatsApp, atau email.</p>`, d => {
    $('#expDl', d).onclick = () => download(name, text, type);
    $('#expCp', d).onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Disalin'); } catch (e) { const t = $('textarea', d); t.focus(); t.select(); toast('Tekan Ctrl+C / Salin'); } };
  });
}
function dialog(html, onMount) {
  const d = $('#dlg'); d.innerHTML = `<div class="dlg-card" role="dialog" aria-modal="true">${html}</div>`; d.hidden = false;
  d.onclick = e => { if (e.target === d) closeDialog(); };
  $$('[data-close]', d).forEach(b => (b.onclick = closeDialog));
  onMount && onMount(d);
}
function closeDialog() { $('#dlg').hidden = true; $('#dlg').innerHTML = ''; }

// ---------------- statistik umum ----------------
const today = () => dayStr();
function dueTerms() { const d = today(); return TERMS.filter(t => DB.cards[t.id] && DB.cards[t.id].due <= d); }
function levelTerms(id) { return TERMS.filter(t => t.lv === id); }
function bumpStreak() {
  const d = today(), st = DB.streak;
  if (st.last === d) return;
  st.count = st.last === addDays(d, -1) ? st.count + 1 : 1; st.last = d;
}
function topInfo(html) { $('#topInfo').innerHTML = html || ''; }
function streakChip() {
  const st = DB.streak, live = st.last === today() || st.last === addDays(today(), -1);
  return `<span class="chip" title="Hari berturut-turut">🔥 ${live ? st.count : 0}</span>`;
}

// ---------------- BERANDA ----------------
function goHome() {
  SES = null; closeOverlay(); setScreen('home'); stage.setMinis([]);
  stage.setScope('heart'); stage.apply('atlas', []); stage.overview('heart'); stage.idleSpin = true;
  $('#stageNote').textContent = 'Model: HRA Visible Human Male (CC BY 4.0) — seret untuk memutar';
  const due = dueTerms().length;
  topInfo(`${streakChip()}<span class="chip ${due ? 'hot' : ''}" title="Struktur jatuh tempo untuk review">↻ ${due} review</span>`);
  const lang = S().lang;
  panel.innerHTML = `
  <div class="home">
    <h1>Kuis ketik anatomi jantung &amp; pembuluh darah</h1>
    <p class="lead">Struktur menyala merah. Ketik namanya dalam bahasa Indonesia, Inggris, atau Latin. Tiga ronde, bantuan makin sedikit, skor di akhir.</p>
    <div class="field"><span class="lbl">Bahasa jawaban</span>
      <div class="seg" id="langSeg">${['id', 'en', 'la', 'mix', 'any'].map(l => `<button data-l="${l}" class="${l === lang ? 'on' : ''}" title="${l === 'any' ? 'Ronde 3 menerima bahasa apa pun' : l === 'mix' ? 'Bahasa diacak per soal' : ''}">${LANG_NAME[l]}</button>`).join('')}</div>
    </div>
    <div class="quick">
      <button class="btn primary" id="btnReview" ${due ? '' : 'disabled'}>↻ Review harian${due ? ` (${due})` : ''}</button>
      <button class="btn" id="btnClass">👥 Mode kelas</button>
      <button class="btn" id="btnAtlas">🔍 Jelajah bebas</button>
    </div>
    <div class="levels">${LEVELS.map(levelCard).join('')}</div>
    <div class="foot">
      <button class="link" id="btnProgress">Kemajuan &amp; ekspor</button> ·
      <button class="link" id="btnCredits">Kredit &amp; lisensi</button> ·
      <span class="muted">v${APP_VERSION}</span>
    </div>
  </div>`;
  $$('#langSeg button').forEach(b => (b.onclick = () => { S().lang = b.dataset.l; save(); $$('#langSeg button').forEach(x => x.classList.toggle('on', x === b)); }));
  $$('[data-play]').forEach(b => (b.onclick = () => startLevel(b.dataset.play)));
  $$('[data-atlas]').forEach(b => (b.onclick = () => openAtlas(b.dataset.atlas)));
  $('#btnReview').onclick = startReview;
  $('#btnClass').onclick = openClass;
  $('#btnAtlas').onclick = () => openAtlas('L1');
  $('#btnProgress').onclick = openProgress;
  $('#btnCredits').onclick = openCredits;
}
function levelCard(L) {
  const p = DB.levels[L.id] || {}, n = L.exam ? L.size : levelTerms(L.id).length;
  const stars = [0, 1, 2].map(i => `<span class="${p.stars?.[i] ? 'on' : ''}">★</span>`).join('');
  return `<article class="lvl">
    <div class="lvl-h"><span class="lvl-id">${L.id}</span><div><b>${esc(L.name)}</b><small>${esc(L.en)} · ${n} struktur</small></div><div class="stars">${stars}</div></div>
    <p>${esc(L.desc)}</p>
    <div class="lvl-f"><span class="muted">${p.best != null ? 'Terbaik ' + fmt(p.best) : 'Belum dimainkan'}</span>
      <span>${L.exam ? '' : `<button class="btn small ghost" data-atlas="${L.id}">Jelajah</button>`}<button class="btn small primary" data-play="${L.id}">Mulai</button></span></div>
  </article>`;
}

// ---------------- JELAJAH (atlas) ----------------
let ATLAS = null;
function openAtlas(levelId) {
  SES = null; setScreen('atlas'); stage.idleSpin = false; stage.setMinis([]);
  ATLAS = { level: levelId, sel: null, xray: false };
  renderAtlas(); const L = LEVELS.find(l => l.id === levelId);
  stage.setScope(L.scope === 'heart' ? 'heart' : 'trunk'); stage.apply('atlas', []);
  stage.overview(L.scope === 'heart' ? 'heart' : 'trunk');
  $('#stageNote').textContent = 'Klik struktur pada model atau pada daftar';
  topInfo(`<span class="chip">Jelajah</span>`);
}
function renderAtlas() {
  const lv = LEVELS.filter(l => !l.exam);
  const list = levelTerms(ATLAS.level);
  const t = ATLAS.sel && T[ATLAS.sel];
  panel.innerHTML = `<div class="atlas">
    <div class="tabs">${lv.map(l => `<button data-lv="${l.id}" class="${l.id === ATLAS.level ? 'on' : ''}">${l.id}</button>`).join('')}</div>
    <h2>${esc(LEVELS.find(l => l.id === ATLAS.level).name)}</h2>
    <label class="tog"><input type="checkbox" id="xrayTog" ${ATLAS.xray ? 'checked' : ''}> Tampilan sinar-X</label>
    <ul class="tlist">${list.map(x => `<li><button data-t="${x.id}" class="${x.id === ATLAS.sel ? 'on' : ''}"><i class="dot c-${x.cat}"></i>${esc(x.n.id)}<small>${esc(x.n.la)}</small></button></li>`).join('')}</ul>
    ${t ? termCard(t) : '<p class="muted">Pilih satu struktur untuk melihat nama dalam tiga bahasa.</p>'}
    <div class="row"><button class="btn primary" id="atlasPlay">Mulai kuis ${ATLAS.level}</button><button class="btn" id="atlasBack">Beranda</button></div>
  </div>`;
  $$('.tabs button').forEach(b => (b.onclick = () => openAtlas(b.dataset.lv)));
  $$('.tlist button').forEach(b => (b.onclick = () => selectAtlas(b.dataset.t)));
  $('#xrayTog').onchange = e => { ATLAS.xray = e.target.checked; paintAtlas(); };
  $('#atlasPlay').onclick = () => startLevel(ATLAS.level);
  $('#atlasBack').onclick = goHome;
}
function termCard(t) {
  return `<div class="tcard">
    <div class="names"><div><span class="lang">ID</span>${esc(t.n.id)}</div><div><span class="lang">EN</span>${esc(t.n.en)}</div><div><span class="lang">LA</span><i>${esc(t.n.la)}</i></div></div>
    ${t.ab ? `<p><b>Singkatan:</b> ${esc(t.ab)}</p>` : ''}
    <p><b>Lokasi:</b> ${esc(t.h)}</p>
    <p><b>Asal kata:</b> ${esc(t.et)}</p>
    <p class="clin"><b>Sudut klinis:</b> ${esc(t.k)}</p>
    ${(t.al.id.length + t.al.en.length + t.al.la.length) ? `<p class="muted small">Juga diterima: ${esc([...t.al.id, ...t.al.en, ...t.al.la].join(' · '))}</p>` : ''}
  </div>`;
}
function selectAtlas(id) {
  ATLAS.sel = id; const t = T[id];
  if (t.lv !== ATLAS.level) ATLAS.level = t.lv;
  paintAtlas(); stage.focus(t.nodes, t.view); renderAtlas();
  const el = $(`.tlist button[data-t="${id}"]`); el && el.scrollIntoView({ block: 'nearest' });
}
function paintAtlas() {
  const t = ATLAS.sel && T[ATLAS.sel];
  stage.apply(ATLAS.xray ? 'quiz' : 'atlas', t ? t.nodes : []);
}
function onPick(name) {
  if (!ATLAS || !name || !app.classList.contains('scr-atlas')) return;
  const id = NODE2TERM[name];
  if (id) selectAtlas(id); else toast('Struktur ini belum masuk kuis');
}

// ---------------- SESI KUIS ----------------
let SES = null;
function startLevel(levelId, opts = {}) {
  const L = LEVELS.find(l => l.id === levelId);
  const seed = opts.seed ?? (Math.random() * 2 ** 32) >>> 0;
  const rand = rng(seed);
  let terms;
  if (L.exam) terms = shuffle(TERMS, rand).slice(0, L.size);
  else terms = levelTerms(levelId);
  const lang = opts.lang || S().lang;
  startSession({
    title: `${L.id} · ${L.name}`, level: L.id, terms, lang, seed, rand,
    rounds: L.exam ? [3] : [1, 2, 3], exam: !!L.exam, cls: opts.cls || null,
  });
}
function startReview() {
  const due = dueTerms(); if (!due.length) return toast('Belum ada struktur yang jatuh tempo.');
  const seed = (Math.random() * 2 ** 32) >>> 0, rand = rng(seed);
  startSession({ title: 'Review harian', level: 'REV', terms: shuffle(due, rand).slice(0, 12), lang: S().lang, seed, rand, rounds: [2, 3], review: true });
}
function startSession(cfg) {
  ATLAS = null; closeDialog();
  const rand = cfg.rand;
  const items = cfg.terms.map((t, i) => {
    let lang = cfg.lang;
    if (lang === 'mix') lang = LANGS[Math.floor(rand() * 3)];
    const shown = lang === 'any' ? 'id' : lang;
    return { i, t, lang, shown, name: t.n[shown], points: {}, res: {}, attempts: { 1: 0, 2: 0, 3: 0 }, firstTry3: false };
  });
  SES = {
    ...cfg, items, rIdx: 0, queue: [], cur: null, busy: false, done: false,
    stats: { keys: 0, wrong: 0, chars: 0, typingMs: 0, start: Date.now() },
  };
  setScreen('quiz'); stage.idleSpin = false;
  const scopes = new Set(items.map(it => LEVELS.find(l => l.id === it.t.lv).scope));
  stage.setScope(scopes.size === 1 && scopes.has('heart') ? 'heart' : 'trunk');
  stage.setMinis(S().minis ? [$('#mini0'), $('#mini1')] : []);
  $('#stageNote').textContent = '';
  beginRound(true);
}
function beginRound(first) {
  const r = SES.rounds[SES.rIdx];
  const last = SES.cur ? SES.cur.idx : null;
  SES.queue = shuffle(SES.items.map(it => it.i), SES.rand, last);
  const go = () => nextItem();
  if (first && SES.rounds.length === 1) return go();
  showOverlay(`<div class="rnd"><small>Ronde ${r}${SES.rounds.length > 1 ? ' dari 3' : ''}</small><b>${ROUND_NAME[r]}</b><span>${{ 1: 'Nama tampil penuh — salin huruf demi huruf.', 2: 'Hanya huruf awal tiap kata yang tampil.', 3: 'Ketik dari ingatan, lalu tekan Enter.' }[r]}</span></div>`, first ? 1300 : 1500, go);
  if (!first) snd.round();
}
function showOverlay(html, ms, then) {
  const o = $('#overlay'); o.innerHTML = html; o.hidden = false; SES && (SES.busy = true);
  setTimeout(() => { o.hidden = true; SES && (SES.busy = false); then && then(); }, ms);
}
function closeOverlay() { $('#overlay').hidden = true; }

function nextItem() {
  if (!SES.queue.length) return endRound();
  const idx = SES.queue.shift(), it = SES.items[idx], r = SES.rounds[SES.rIdx];
  SES.cur = { idx, typed: '', errors: 0, hints: 0, reveal: false, needRetry: false, isRetry: it.attempts[r] > 0, t0: Date.now(), firstKey: 0 };
  it.attempts[r]++;
  stage.apply('quiz', it.t.nodes); stage.focus(it.t.nodes, it.t.view);
  renderQuiz();
}
function endRound() {
  SES.rIdx++;
  if (SES.rIdx >= SES.rounds.length) return finish();
  beginRound(false);
}
function curItem() { return SES.items[SES.cur.idx]; }
function curRound() { return SES.rounds[SES.rIdx]; }

function useOSK() {
  const k = S().kb;
  if (k === 'screen') return true;
  if (k === 'system') return false;
  return true; // 'auto': keyboard layar selalu tampil (seperti video); keyboard fisik tetap bisa dipakai
}

function renderQuiz() {
  const it = curItem(), r = curRound(), done = SES.items.filter(x => x.points[r] != null).length;
  topInfo(`<span class="chip">${esc(SES.title)}</span>${streakChip()}`);
  const L = it.lang === 'any' ? 'Bebas' : LANG_LABEL[it.shown];
  panel.innerHTML = `<div class="quiz">
    <div class="qmeta"><span>Ronde ${r} · ${ROUND_NAME[r]} · <b>${done + 1}</b> / ${SES.items.length}</span>
      <span class="lang-chip l-${it.lang}">${L}</span>
      <button class="link" id="quitBtn">Keluar</button></div>
    <div class="prog"><i style="width:${(100 * (SES.rIdx * SES.items.length + done) / (SES.rounds.length * SES.items.length)).toFixed(1)}%"></i></div>
    <div id="word" class="word" tabindex="0" aria-live="polite"></div>
    <div id="hint" class="hint"></div>
    <div id="reveal" class="reveal"></div>
    ${r === 3 ? `<div class="r3act"><button class="btn small" id="hintBtn">Petunjuk (−0,5)</button><button class="btn small" id="skipBtn">Lewati</button><button class="btn small primary" id="checkBtn">Periksa ⏎</button></div>` : ''}
    ${useOSK() ? osk(r) : ''}
  </div>`;
  $('#quitBtn').onclick = async () => { if (await ask('Keluar dari sesi ini? Kemajuan sesi tidak disimpan.', 'Keluar')) goHome(); };
  if (r === 3) {
    $('#hintBtn').onclick = giveHint; $('#skipBtn').onclick = () => submit(true); $('#checkBtn').onclick = () => submit();
  }
  $$('.osk [data-k]').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); handleKey(b.dataset.k); }));
  $('#word').onclick = () => { if (!useOSK() || S().kb === 'system') focusSys(); };
  if (S().kb === 'system') focusSys();
  paintWord();
}
function osk(r) {
  const rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const k = c => `<button data-k="${c}" class="k" aria-label="${c}">${c}</button>`;
  return `<div class="osk" aria-hidden="true">
    ${rows.map((row, i) => `<div class="krow">${[...row].map(k).join('')}${i === 2 && r === 3 ? `<button data-k="\b" class="k wide">⌫</button>` : ''}</div>`).join('')}
    <div class="krow"><button data-k=" " class="k space">spasi</button>${r === 3 ? `<button data-k="\n" class="k wide enter">⏎</button>` : ''}</div>
  </div>`;
}
function paintWord() {
  const it = curItem(), r = curRound(), c = SES.cur, w = $('#word'); if (!w) return;
  const name = it.name;
  let html = '';
  if (r === 3) {
    html = `<span class="typed">${esc(c.typed)}</span><span class="caret"></span>`;
    if (!c.typed) html += `<span class="ph">ketik nama…</span>`;
  } else {
    const masked = maskFirstLetters(name);
    for (let i = 0; i < name.length; i++) {
      const ch = name[i];
      if (i < c.typed.length) html += `<span class="ok">${esc(ch)}</span>`;
      else {
        if (i === c.typed.length) html += '<span class="caret"></span>';
        const g = r === 1 || c.reveal ? ch : masked[i];
        html += ch === ' ' ? '<span class="sp"> </span>' : `<span class="${g === '•' ? 'dot' : 'ghost'}">${esc(g)}</span>`;
      }
    }
    if (c.typed.length >= name.length) html += '<span class="caret"></span>';
  }
  w.innerHTML = html;
  w.classList.toggle('long', name.length > 26);
  $('#hint').textContent = r === 1 ? `${it.t.et}` : `${it.t.h}`;
  // sorot tombol berikutnya (ronde 1, atau ronde 2 setelah jawaban dibuka)
  $$('.osk .k').forEach(b => b.classList.remove('next'));
  if (r === 1 || (r === 2 && c.reveal)) {
    const nx = name[c.typed.length];
    if (nx != null) { const key = nx === ' ' ? ' ' : norm(nx); const b = $(`.osk [data-k="${CSS.escape(key)}"]`); b && b.classList.add('next'); }
  }
}
function flashKey(ch, cls) {
  const b = $(`.osk [data-k="${CSS.escape(ch)}"]`); if (!b) return;
  b.classList.add(cls); setTimeout(() => b.classList.remove(cls), 220);
}
function shake() { const w = $('#word'); if (!w) return; w.classList.remove('shake'); void w.offsetWidth; w.classList.add('shake'); }

function handleKey(k) {
  if (!SES || SES.busy || SES.done || !SES.cur || !$('#word')) return;
  const it = curItem(), r = curRound(), c = SES.cur;
  if (!c.firstKey) c.firstKey = Date.now();
  if (r === 3) {
    if (k === '\n') return submit();
    if (k === '\b') c.typed = c.typed.slice(0, -1);
    else if (k.length === 1 && c.typed.length < 60) { c.typed += k; SES.stats.chars++; snd.tick(); }
    flashKey(k === '\b' ? '\b' : k, 'press');
    return paintWord();
  }
  if (k === '\n' || k === '\b') return;
  const name = it.name, exp = name[c.typed.length];
  if (exp == null) return;
  if (sameChar(k, exp)) { c.typed += exp; }
  else if (exp === ' ' && sameChar(k, name[c.typed.length + 1] || '')) { c.typed += ' ' + name[c.typed.length + 1]; }
  else {
    c.errors++; SES.stats.wrong++; snd.err(); shake(); flashKey(norm(k) || k, 'bad');
    if (r === 2 && c.errors >= 3 && !c.reveal) { c.reveal = true; c.needRetry = true; $('#reveal').textContent = 'Jawaban dibuka — selesaikan ketikan; soal ini akan diulang.'; }
    return paintWord();
  }
  SES.stats.keys++; SES.stats.chars++; snd.tick(); flashKey(k === ' ' ? ' ' : norm(k), 'press');
  paintWord();
  if (c.typed.length >= name.length) completeTyped();
}
function completeTyped() {
  const it = curItem(), r = curRound(), c = SES.cur;
  SES.stats.typingMs += Date.now() - (c.firstKey || c.t0);
  if (r === 1) { record(it, 1, { firstTry: c.errors === 0, errors: c.errors }); return advance(true); }
  // ronde 2
  if (c.needRetry) {
    if (it.attempts[2] <= 2) { SES.queue.push(it.i); return advance(false, 'Akan diulang di akhir ronde'); }
    record(it, 2, { failed: true, errors: c.errors }); return advance(false);
  }
  record(it, 2, { retry: c.isRetry, errors: c.errors, firstTry: !c.isRetry && c.errors === 0 });
  advance(true);
}
function giveHint() {
  if (!SES || SES.busy) return;
  const it = curItem(), c = SES.cur, name = it.name;
  let k = 0; const ty = norm(c.typed), nn = norm(name);
  while (k < ty.length && ty[k] === nn[k]) k++;
  if (k >= name.length) return;
  c.hints++; c.typed = name.slice(0, k + 1); paintWord(); toast(`Petunjuk ${c.hints} (−0,5 poin)`, 1200);
}
function submit(skip = false) {
  if (!SES || SES.busy) return;
  const it = curItem(), c = SES.cur;
  if (!skip && !norm(c.typed)) { shake(); return; }
  SES.stats.typingMs += Date.now() - (c.firstKey || c.t0);
  const res = skip ? { ok: false } : judge(it.t, it.lang === 'any' ? 'any' : it.lang, c.typed, { allowNear: S().near });
  if (res.ok || res.near) {
    const first = !c.isRetry && !res.near && c.hints === 0;
    record(it, 3, { retry: c.isRetry, near: !!res.near, hints: c.hints, firstTry: first });
    it.firstTry3 = first;
    if (res.near) { snd.near(); $('#reveal').innerHTML = `Hampir benar — ejaan baku: <b>${esc(it.name)}</b>`; return advance(true, null, 1600); }
    return advance(true);
  }
  snd.err(); shake();
  $('#reveal').innerHTML = `${skip ? 'Dilewati' : 'Belum tepat'} — jawabannya: <b>${esc(it.name)}</b>${it.lang === 'any' ? '' : ` <span class="muted">(${LANGS.filter(l => l !== it.shown).map(l => esc(it.t.n[l])).join(' · ')})</span>`}`;
  if (it.attempts[3] <= 2) { SES.queue.push(it.i); return advance(false, null, 2200); }
  record(it, 3, { failed: true, hints: c.hints }); advance(false, null, 2200);
}
function record(it, r, res) { it.res[r] = res; it.points[r] = roundPoints(r, res); }
function advance(good, note, ms) {
  SES.busy = true;
  if (good) { snd.ok(); const w = $('#word'); w && w.classList.add('done'); }
  if (note) $('#reveal').textContent = note;
  setTimeout(() => { if (!SES) return; SES.busy = false; nextItem(); }, ms || (good ? 450 : 900));
}

// ---------------- HASIL ----------------
function finish() {
  SES.done = true; stage.setMinis([]);
  const items = SES.items, rounds = SES.rounds, d = today();
  const score = finalScore(items, rounds), gr = grade(score);
  const has3 = rounds.includes(3);
  const ft = has3 ? items.filter(it => it.firstTry3).length : 0;
  const totalKeys = SES.stats.keys + SES.stats.wrong;
  const acc = totalKeys ? 100 * SES.stats.keys / totalKeys : 100;
  const mins = SES.stats.typingMs / 60000;
  const wpm = mins > 0 ? (SES.stats.chars / 5) / mins : 0;
  const dur = (Date.now() - SES.stats.start) / 1000;
  const allFirst = has3 && ft === items.length;
  // simpan kemajuan
  const lvIds = SES.review ? [...new Set(items.map(it => it.t.lv))] : [SES.level];
  for (const id of lvIds) {
    const p = DB.levels[id] || (DB.levels[id] = { best: null, stars: [false, false, false], plays: 0, firstDate: d });
    if (!SES.review) {
      p.best = p.best == null ? score : Math.max(p.best, score); p.plays++;
      p.stars[0] = true; if (allFirst) p.stars[1] = true;
    }
    if (d > (p.firstDate || d) && score >= 70) p.stars[2] = true;
  }
  if (has3) for (const it of items) DB.cards[it.t.id] = leitner(DB.cards[it.t.id], it.firstTry3, d);
  bumpStreak();
  const rec = {
    date: new Date().toISOString(), level: SES.level, lang: SES.lang, score, grade: gr.g,
    firstTry: has3 ? Math.round(100 * ft / items.length) : null, code: SES.cls?.code || '', name: SES.cls?.name || '', nim: SES.cls?.nim || '',
  };
  DB.history.unshift(rec); DB.history = DB.history.slice(0, 300); save();
  SES.result = { score, gr, ft, acc, wpm, dur, rec };
  renderResults();
}
function statusText(it) {
  const r3 = it.res[3], r2 = it.res[2];
  if (r3) {
    if (r3.failed) return ['bad', 'gagal di ronde 3'];
    if (it.firstTry3) return ['good', 'benar pertama kali'];
    if (r3.near) return ['mid', 'hampir benar (ejaan)'];
    if (r3.hints) return ['mid', `benar dengan ${r3.hints} petunjuk`];
    if (r3.retry) return ['mid', 'salah di ronde 3, benar saat diulang'];
  }
  if (r2 && (r2.failed || r2.retry)) return ['mid', r2.failed ? 'gagal di ronde 2' : 'salah di ronde 2, benar saat diulang'];
  return ['good', 'selesai'];
}
function renderResults() {
  setScreen('results'); const R = SES.result, items = SES.items;
  const nItems = items.length, Lname = SES.review ? 'dari review' : LEVELS.find(l => l.id === SES.level).name.toLowerCase();
  const langTxt = SES.lang === 'mix' ? 'tiga bahasa' : SES.lang === 'any' ? 'bahasa apa pun' : 'bahasa ' + LANG_NAME[SES.lang];
  const headline = SES.rounds.includes(3)
    ? `Kamu bisa menyebut ${R.ft} dari ${nItems} struktur ${esc(Lname)} dari ingatan, dalam ${langTxt}.`
    : `Sesi selesai: ${nItems} struktur.`;
  const p = DB.levels[SES.level] || { stars: [] };
  const due = SES.rounds.includes(3) ? items.map(it => DB.cards[it.t.id]?.due).filter(Boolean).sort()[0] : null;
  const dueTxt = due ? (due === addDays(today(), 1) ? 'besok' : `${daysBetween(today(), due)} hari lagi`) : '—';
  topInfo(`<span class="chip">${esc(SES.title)}</span>${streakChip()}`);
  const wrongIdx = items.filter(it => !it.firstTry3).map(it => it.t.id);
  panel.innerHTML = `<div class="results">
    <p class="crumb">${esc(SES.title)} · selesai · ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}${SES.cls ? ` · ${esc(SES.cls.code)}` : ''}</p>
    <h1>${headline}</h1>
    <div class="kpis">
      <div class="kpi big"><small>Skor</small><b>${fmt(R.score)}</b><span class="grade g-${R.gr.g}">${R.gr.g}</span></div>
      <div class="kpi"><small>Recall pertama</small><b>${SES.rounds.includes(3) ? Math.round(100 * R.ft / nItems) + '%' : '—'}</b></div>
      <div class="kpi"><small>Review berikutnya</small><b>${dueTxt}</b></div>
      <div class="kpi"><small>KPM · akurasi</small><b>${Math.round(R.wpm)} · ${Math.round(R.acc)}%</b></div>
      <div class="kpi"><small>Durasi</small><b>${Math.floor(R.dur / 60)}:${String(Math.round(R.dur % 60)).padStart(2, '0')}</b></div>
    </div>
    <p class="gmsg">${esc(R.gr.msg)}</p>
    ${SES.review || SES.exam ? '' : `<ul class="starlist">
      <li class="${p.stars?.[0] ? 'on' : ''}">★ Selesaikan level</li>
      <li class="${p.stars?.[1] ? 'on' : ''}">★ Ronde 3 tanpa salah dan tanpa petunjuk</li>
      <li class="${p.stars?.[2] ? 'on' : ''}">★ Ingat lagi di hari lain (skor ≥ 70)</li></ul>`}
    <div class="row">
      ${wrongIdx.length && SES.rounds.includes(3) ? `<button class="btn primary" id="redoWrong">Ulangi yang salah (${wrongIdx.length})</button>` : ''}
      <button class="btn" id="again">Ulangi level</button>
      ${nextLevel() ? `<button class="btn" id="nextLv">Level berikutnya →</button>` : ''}
      <button class="btn" id="csvBtn">Ekspor CSV</button>
      <button class="btn" id="copyBtn">Salin ringkasan</button>
      <button class="btn ghost" id="homeBtn2">Beranda</button>
    </div>
    <h2>Yang kamu kerjakan</h2>
    <div class="cards">${items.map(it => { const [cls, txt] = statusText(it); return `<div class="rc">
      <div class="rc-h"><b>${esc(it.name)}</b>${it.t.ab ? `<span class="ab">${esc(it.t.ab)}</span>` : ''}</div>
      <div class="rc-n">${LANGS.filter(l => l !== it.shown).map(l => `<span><i>${LANG_LABEL[l]}</i> ${esc(it.t.n[l])}</span>`).join('')}</div>
      <div class="rc-e">${esc(it.t.et)}</div>
      <div class="st ${cls}">${txt} · ${fmt(SES.rounds.reduce((s, r) => s + (it.points[r] || 0), 0), 1)} poin</div></div>`; }).join('')}</div>
    <h2>Sudut klinis</h2>
    <div class="clinical">${items.map(it => `<p><b>${esc(it.t.n.id)}.</b> ${esc(it.t.k)}</p>`).join('')}</div>
  </div>`;
  $('#again').onclick = () => SES.review ? startReview() : startLevel(SES.level, { lang: SES.lang, cls: SES.cls, seed: SES.cls ? SES.seed : undefined });
  $('#homeBtn2').onclick = goHome;
  const nl = nextLevel(); if (nl) $('#nextLv').onclick = () => startLevel(nl);
  if ($('#redoWrong')) $('#redoWrong').onclick = () => {
    const seed = (Math.random() * 2 ** 32) >>> 0;
    startSession({ title: `${SES.title} · ulang`, level: SES.level, terms: wrongIdx.map(id => T[id]), lang: SES.lang, seed, rand: rng(seed), rounds: [2, 3], review: true });
  };
  $('#csvBtn').onclick = exportCSV;
  $('#copyBtn').onclick = () => copy(summaryText());
  stage.apply('atlas', []); stage.idleSpin = true;
}
function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }
function nextLevel() { if (SES.review || SES.cls) return null; const i = LEVELS.findIndex(l => l.id === SES.level); return LEVELS[i + 1]?.id || null; }
function summaryText() {
  const R = SES.result, c = SES.cls;
  return `CardioType 3D | ${SES.title} | ${LANG_NAME[SES.lang]}${c ? ` | ${c.code} | ${c.name} | ${c.nim}` : ''} | Skor ${fmt(R.score)} (${R.gr.g}) | Recall pertama ${SES.rounds.includes(3) ? Math.round(100 * R.ft / SES.items.length) + '%' : '-'} | ${new Date().toLocaleString('id-ID')}`;
}
function exportCSV() {
  const c = SES.cls || {}, R = SES.result;
  const head = ['tanggal', 'kode_kelas', 'nama', 'nim', 'level', 'bahasa', 'struktur', 'jawaban', 'bahasa_soal', 'poin_r1', 'poin_r2', 'poin_r3', 'status', 'skor_sesi', 'predikat'];
  const rows = SES.items.map(it => [R.rec.date, c.code || '', c.name || '', c.nim || '', SES.level, SES.lang, it.t.id, it.name, it.shown, it.points[1] ?? '', it.points[2] ?? '', it.points[3] ?? '', statusText(it)[1], R.score, R.gr.g]);
  showText('Ekspor hasil (CSV)', `cardiotype3d_${SES.level}_${(c.nim || 'sesi')}_${today()}.csv`, '﻿' + [head, ...rows].map(r => r.map(csvEscape).join(',')).join('\n'), 'text/csv');
}

// ---------------- MODE KELAS ----------------
function openClass() {
  const lv = LEVELS;
  dialog(`<h2>Mode kelas</h2>
    <div class="tabs2"><button class="on" data-tab="mhs">Mahasiswa</button><button data-tab="dsn">Dosen</button></div>
    <div data-pane="mhs">
      <p class="muted">Masukkan kode dari dosen. Semua mahasiswa dengan kode yang sama mendapat soal dan urutan yang sama.</p>
      <label>Kode sesi<input id="ccode" placeholder="CT-L4-ID-K3F9Q" value=""></label>
      <label>Nama<input id="cname" value="${esc(DB.student.name)}"></label>
      <label>NIM<input id="cnim" value="${esc(DB.student.nim)}"></label>
      <div class="row"><button class="btn primary" id="cstart">Mulai</button><button class="btn ghost" data-close>Batal</button></div>
    </div>
    <div data-pane="dsn" hidden>
      <p class="muted">Pilih level dan bahasa, lalu bagikan kode ke mahasiswa. Hasil dikumpulkan lewat berkas CSV atau ringkasan yang mereka kirim.</p>
      <label>Level<select id="dlv">${lv.map(l => `<option value="${l.id}">${l.id} · ${esc(l.name)}</option>`).join('')}</select></label>
      <label>Bahasa<select id="dlang">${['id', 'en', 'la', 'mix', 'any'].map(l => `<option value="${l}">${LANG_NAME[l]}</option>`).join('')}</select></label>
      <div class="row"><button class="btn primary" id="dgen">Buat kode</button></div>
      <div id="dcode" class="bigcode"></div>
    </div>`, d => {
    $$('.tabs2 button', d).forEach(b => (b.onclick = () => {
      $$('.tabs2 button', d).forEach(x => x.classList.toggle('on', x === b));
      $$('[data-pane]', d).forEach(p => (p.hidden = p.dataset.pane !== b.dataset.tab));
    }));
    $('#dgen', d).onclick = () => {
      const lang = $('#dlang', d).value, code = makeClassCode($('#dlv', d).value, lang, (Math.random() * 36 ** 5) >>> 0);
      $('#dcode', d).innerHTML = `<b>${code}</b><button class="btn small" id="dcopy">Salin</button>`;
      $('#dcopy', d).onclick = () => copy(code);
    };
    $('#cstart', d).onclick = () => {
      const code = $('#ccode', d).value.trim().toUpperCase(), p = parseClassCode(code);
      const name = $('#cname', d).value.trim(), nim = $('#cnim', d).value.trim();
      if (!p || !LEVELS.find(l => l.id === p.level)) return toast('Kode tidak valid. Contoh: CT-L4-ID-K3F9Q');
      if (!name || !nim) return toast('Isi nama dan NIM.');
      DB.student = { name, nim }; save();
      startLevel(p.level, { seed: p.seed, lang: p.lang, cls: { code, name, nim } });
    };
  });
}

// ---------------- PENGATURAN, KEMAJUAN, KREDIT ----------------
function openSettings() {
  const s = S();
  const opt = (k, v, label) => `<button data-k="${k}" data-v="${v}" class="${String(s[k]) === String(v) ? 'on' : ''}">${label}</button>`;
  dialog(`<h2>Pengaturan</h2>
    <div class="set"><span>Tema</span><div class="seg">${opt('theme', 'dark', 'Gelap')}${opt('theme', 'light', 'Terang')}</div></div>
    <div class="set"><span>Ukuran huruf</span><div class="seg">${opt('font', 0, 'Kecil')}${opt('font', 1, 'Normal')}${opt('font', 2, 'Besar')}${opt('font', 3, 'Sangat besar')}</div></div>
    <div class="set"><span>Warna target</span><div class="seg">${opt('cb', false, 'Merah')}${opt('cb', true, 'Oranye (buta warna)')}</div></div>
    <div class="set"><span>Keyboard</span><div class="seg">${opt('kb', 'auto', 'Layar + fisik')}${opt('kb', 'system', 'Keyboard sistem')}</div></div>
    <div class="set"><span>Hampir benar (1 huruf, kata ≥ 8)</span><div class="seg">${opt('near', true, 'Setengah poin')}${opt('near', false, 'Dianggap salah')}</div></div>
    <div class="set"><span>Miniatur 2 sudut</span><div class="seg">${opt('minis', true, 'Tampil')}${opt('minis', false, 'Sembunyi')}</div></div>
    <div class="set"><span>Suara</span><div class="seg">${opt('sound', true, 'Nyala')}${opt('sound', false, 'Mati')}</div></div>
    <div class="row"><button class="btn primary" data-close>Selesai</button></div>`, d => {
    $$('.seg button', d).forEach(b => (b.onclick = () => {
      let v = b.dataset.v; v = v === 'true' ? true : v === 'false' ? false : /^\d$/.test(v) ? Number(v) : v;
      s[b.dataset.k] = v; save(); applySettings();
      $$(`.seg button[data-k="${b.dataset.k}"]`, d).forEach(x => x.classList.toggle('on', x === b));
      if (SES && !SES.done && (b.dataset.k === 'kb' || b.dataset.k === 'minis')) { stage.setMinis(S().minis ? [$('#mini0'), $('#mini1')] : []); renderQuiz(); }
    }));
  });
}
function openProgress() {
  const h = DB.history.slice(0, 30);
  const boxes = [1, 2, 3, 4, 5].map(b => TERMS.filter(t => DB.cards[t.id]?.box === b).length);
  dialog(`<h2>Kemajuan</h2>
    <p>Struktur per kotak Leitner (1 = baru dipelajari, 5 = mantap): ${boxes.map((n, i) => `<b>K${i + 1}</b> ${n}`).join(' · ')} · belum dipelajari ${TERMS.length - boxes.reduce((a, b) => a + b, 0)}</p>
    <table class="hist"><thead><tr><th>Tanggal</th><th>Level</th><th>Bahasa</th><th>Skor</th><th>Kelas</th></tr></thead><tbody>
    ${h.map(r => `<tr><td>${new Date(r.date).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${r.level}</td><td>${LANG_NAME[r.lang] || r.lang}</td><td>${fmt(r.score)} ${r.grade}</td><td>${esc(r.code)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Belum ada sesi.</td></tr>'}
    </tbody></table>
    <div class="row"><button class="btn" id="expHist">Ekspor riwayat CSV</button><button class="btn" id="expJson">Cadangkan kemajuan (JSON)</button>
    <label class="btn">Pulihkan…<input type="file" id="impJson" accept=".json,application/json" hidden></label>
    <button class="btn ghost" id="resetAll">Hapus semua kemajuan</button><button class="btn primary" data-close>Tutup</button></div>`, d => {
    $('#expHist', d).onclick = () => showText('Riwayat (CSV)', `cardiotype3d_riwayat_${today()}.csv`, '﻿' + [['tanggal', 'level', 'bahasa', 'skor', 'predikat', 'recall_pertama', 'kode', 'nama', 'nim'], ...DB.history.map(r => [r.date, r.level, r.lang, r.score, r.grade, r.firstTry ?? '', r.code, r.name, r.nim])].map(r => r.map(csvEscape).join(',')).join('\n'), 'text/csv');
    $('#expJson', d).onclick = () => showText('Cadangan kemajuan (JSON)', `cardiotype3d_kemajuan_${today()}.json`, JSON.stringify(DB), 'application/json');
    $('#impJson', d).onchange = async e => {
      try { const j = JSON.parse(await e.target.files[0].text()); if (!j.settings || !j.levels) throw 0; DB = { ...structuredClone(DEFAULT), ...j }; save(); applySettings(); closeDialog(); goHome(); toast('Kemajuan dipulihkan'); }
      catch (err) { toast('Berkas tidak valid'); }
    };
    $('#resetAll', d).onclick = async () => { if (await ask('Hapus semua kemajuan, riwayat, dan jadwal review? Tindakan ini tidak bisa dibatalkan.', 'Hapus')) { const s = DB.settings; DB = structuredClone(DEFAULT); DB.settings = s; save(); goHome(); } };
  });
}
function openCredits() {
  dialog(`<h2>Kredit &amp; lisensi</h2>
    <p><b>Model 3D.</b> Human Reference Atlas (HuBMAP, NIH): <i>3D Reference Organ for Heart, Male v1.3</i> dan <i>Blood Vasculature, Male v1.3</i>, dibuat dari data Visible Human Male (National Library of Medicine). Lisensi CC BY 4.0. Mesh disederhanakan dan dikompresi untuk aplikasi ini.</p>
    <p><b>Perangkat lunak.</b> three.js (MIT). Huruf Atkinson Hyperlegible, Braille Institute (SIL Open Font License).</p>
    <p><b>Istilah.</b> Nama Latin mengikuti Terminologia Anatomica (TA98, dengan alias TA2). Istilah Indonesia dan sudut klinis disusun untuk pendidikan dan masih menunggu validasi dosen anatomi; bukan pengganti buku ajar atau pedoman klinis.</p>
    <p><b>Catatan model.</b> Model belum memuat aurikula, sistem konduksi, cabang sirkumfleks, arteri vertebralis, dan arteri tungkai; struktur ini menyusul pada versi berikutnya.</p>
    <p class="muted">CardioType 3D v${APP_VERSION} · data istilah v${DATA.version}</p>
    <div class="row"><button class="btn primary" data-close>Tutup</button></div>`);
}

// ---------------- input keyboard ----------------
function focusSys() { const i = $('#sysInput'); i.value = ''; i.focus({ preventScroll: true }); }
document.addEventListener('keydown', e => {
  if (!$('#dlg').hidden) { if (e.key === 'Escape') closeDialog(); return; }
  if (!SES || SES.done || !app.classList.contains('scr-quiz')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.activeElement === $('#sysInput')) return; // ditangani oleh event input
  const k = e.key;
  if (k === 'Enter') { e.preventDefault(); handleKey('\n'); }
  else if (k === 'Backspace') { e.preventDefault(); handleKey('\b'); }
  else if (k.length === 1 && /[\p{L} ]/u.test(k)) { e.preventDefault(); handleKey(k.toLowerCase()); }
});
// keyboard sistem (HP): baca karakter yang masuk lalu kosongkan
const sys = $('#sysInput');
sys.addEventListener('input', () => {
  const v = sys.value; sys.value = '';
  for (const ch of v) handleKey(ch === '\n' ? '\n' : ch.toLowerCase());
});
sys.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); handleKey('\n'); }
  else if (e.key === 'Backspace') { e.preventDefault(); handleKey('\b'); }
});

// ---------------- mulai ----------------
async function boot() {
  applySettings();
  goHome();
  try {
    let buf;
    if (window.__GLB_B64) {
      const bin = atob(window.__GLB_B64); const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      buf = u.buffer;
    } else buf = await (await fetch('assets/cardio.glb')).arrayBuffer();
    await stage.load(buf);
    stage.setCategories(nodeCat);
    const missing = TERMS.flatMap(t => t.nodes.filter(n => !stage.meshes.has(n)));
    if (missing.length) console.warn('Mesh tidak ditemukan:', missing);
    $('#loading').hidden = true;
    stage.setScope('heart'); stage.apply('atlas', []); stage.overview('heart'); stage.idleSpin = true;
    window.__ready = true;
  } catch (e) {
    console.error(e); $('#loading').textContent = 'Model 3D gagal dimuat: ' + e.message;
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !window.__NO_SW) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
// API kecil untuk pengujian otomatis
window.__ct = { DB: () => DB, SES: () => SES, handleKey, startLevel, goHome, T, TERMS, stage };
boot();
