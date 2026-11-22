// Logika murni (tanpa DOM): normalisasi jawaban, pencocokan, skor, Leitner, PRNG.
// Diuji oleh tests/core.test.mjs dan diporting ke Python (cardiotype3d.py --cek).

export const LANGS = ['id', 'en', 'la'];
export const LANG_LABEL = { id: 'ID', en: 'EN', la: 'LA' };

/** huruf kecil, buang diakritik & tanda baca, rapatkan spasi */
export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[.,\-–—/()'’"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** untuk pencocokan huruf demi huruf (ronde 1–2): bandingkan satu karakter */
export function sameChar(a, b) {
  return norm(a) === norm(b) || (a === ' ' && b === ' ');
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = new Array(n + 1), cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[n];
}

/** semua jawaban yang diterima untuk istilah t pada bahasa lang ('any' = semua bahasa) */
export function accepted(t, lang) {
  const langs = lang === 'any' ? LANGS : [lang];
  const out = [];
  for (const l of langs) {
    out.push(t.n[l]);
    for (const a of (t.al && t.al[l]) || []) out.push(a);
  }
  return [...new Set(out.map(norm))];
}

/**
 * Nilai jawaban bebas (ronde 3).
 * return {ok:true} | {near:true, target} | {ok:false}
 */
export function judge(t, lang, input, { allowNear = true } = {}) {
  const x = norm(input);
  if (!x) return { ok: false };
  const acc = accepted(t, lang);
  if (acc.includes(x)) return { ok: true };
  if (allowNear) {
    for (const a of acc) {
      if (a.replace(/ /g, '').length >= 8 && levenshtein(x, a) === 1) return { near: true, target: a };
    }
  }
  return { ok: false };
}

/** tampilan ronde 2: huruf awal tiap kata + titik untuk sisa huruf */
export function maskFirstLetters(name) {
  return name.split(' ').map(w => w ? w[0] + '•'.repeat(w.length - 1) : '').join(' ');
}

// ---------- skor ----------
export const ROUND_WEIGHT = { 1: 1, 2: 2, 3: 3 };
export const HINT_PENALTY = 0.5;

/**
 * Poin satu ronde untuk satu struktur.
 * r: nomor ronde; res: {firstTry:boolean, retry:boolean, near:boolean, failed:boolean, hints:number, errors:number}
 */
export function roundPoints(r, res) {
  const w = ROUND_WEIGHT[r];
  if (res.failed) return 0;
  let p;
  if (r === 1) p = w;                                  // salin: selalu penuh bila selesai
  else if (r === 2) p = res.retry ? w / 2 : w;          // huruf awal
  else p = (res.retry || res.near) ? w / 2 : w;         // dari ingatan
  p -= HINT_PENALTY * (res.hints || 0);
  return Math.max(0, p);
}

/** skor 0–100: 100 × Σ poin / Σ poin maksimum */
export function finalScore(items, rounds) {
  const maxPer = rounds.reduce((s, r) => s + ROUND_WEIGHT[r], 0);
  if (!items.length) return 0;
  let sum = 0;
  for (const it of items) for (const r of rounds) sum += it.points[r] || 0;
  return Math.round(1000 * sum / (maxPer * items.length)) / 10;
}

export function grade(score) {
  if (score >= 85) return { g: 'A', msg: 'Siap ujian untuk level ini.' };
  if (score >= 70) return { g: 'B', msg: 'Ulangi struktur yang salah besok.' };
  if (score >= 55) return { g: 'C', msg: 'Ulangi level dari ronde 1.' };
  return { g: 'D', msg: 'Buka mode Jelajah dulu, lalu ulangi.' };
}

// ---------- review berjarak (Leitner, 5 kotak) ----------
export const BOX_DAYS = [1, 3, 7, 14, 30];

export function dayStr(d = new Date()) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export function addDays(ds, n) {
  const [y, m, d] = ds.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return dayStr(t);
}
/** perbarui kartu Leitner setelah sesi */
export function leitner(card, firstTry, today) {
  const box = firstTry ? Math.min(5, (card?.box || 0) + 1) : 1;
  return { box, due: addDays(today, BOX_DAYS[box - 1]), last: today };
}

// ---------- PRNG berseed & pengacakan ----------
export function seedFrom(str) {
  let h = 2166136261 >>> 0;
  for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Fisher–Yates; hindari elemen pertama = 'avoidFirst' (struktur sama berturut-turut antar ronde) */
export function shuffle(arr, rand, avoidFirst) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  if (avoidFirst != null && a.length > 1 && a[0] === avoidFirst) [a[0], a[1]] = [a[1], a[0]];
  return a;
}

// ---------- kode kelas ----------
// format: CT-<LEVEL>-<BAHASA>-<SEED base36>, mis. CT-L4-ID-K3F9Q
export function makeClassCode(level, lang, seed) {
  return `CT-${level}-${lang.toUpperCase()}-${(seed >>> 0).toString(36).toUpperCase()}`;
}
export function parseClassCode(code) {
  const m = String(code || '').trim().toUpperCase().match(/^CT-(L\d+|REV)-(ID|EN|LA|MIX|ANY)-([0-9A-Z]{1,8})$/);
  if (!m) return null;
  return { level: m[1], lang: m[2].toLowerCase(), seed: parseInt(m[3], 36) >>> 0 };
}

export function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
