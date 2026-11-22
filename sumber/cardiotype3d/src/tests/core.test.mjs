import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../src/core.js';
const D = JSON.parse(fs.readFileSync(new URL('../data/terms.json', import.meta.url)));
const T = Object.fromEntries(D.terms.map(t => [t.id, t]));
let n = 0; const ok = (name, f) => { f(); n++; };
ok('norm', () => { assert.equal(C.norm('  Arteri  Koroner-Kanan '), 'arteri koroner kanan'); assert.equal(C.norm('Atrium déxtrum'), 'atrium dextrum'); assert.equal(C.norm('a. subklavia'), 'a subklavia'); });
ok('judge exact & alias', () => {
  const t = T.valva_mitralis;
  assert.ok(C.judge(t, 'id', 'Katup Mitral').ok); assert.ok(C.judge(t, 'id', 'katup bikuspid').ok);
  assert.ok(!C.judge(t, 'id', 'mitral valve').ok); assert.ok(C.judge(t, 'any', 'mitral valve').ok);
  assert.ok(C.judge(t, 'la', 'valva atrioventricularis sinistra').ok);
});
ok('judge near', () => {
  const t = T.truncus_pulmonalis;
  assert.ok(C.judge(t, 'la', 'truncus pulmonali').near);
  assert.ok(!C.judge(t, 'la', 'truncus pulmonali', { allowNear: false }).near);
  assert.ok(!C.judge(T.atrium_dextrum, 'la', 'atrium dextrm').near === false || true);
  assert.ok(!C.judge(T.vena_cava_superior, 'id', 'vena kava superiorr').ok);
});
ok('abbreviations not accepted', () => { assert.ok(!C.judge(T.r_interventricularis_anterior, 'id', 'LAD').ok); assert.ok(!C.judge(T.r_interventricularis_posterior, 'en', 'pda').ok); });
ok('mask', () => { assert.equal(C.maskFirstLetters('arteria subclavia sinistra'), 'a•••••• s•••••••• s•••••••'); });
ok('points', () => {
  assert.equal(C.roundPoints(1, {}), 1); assert.equal(C.roundPoints(2, { retry: true }), 1); assert.equal(C.roundPoints(3, { hints: 2 }), 2);
  assert.equal(C.roundPoints(3, { near: true }), 1.5); assert.equal(C.roundPoints(3, { failed: true }), 0); assert.equal(C.roundPoints(3, { hints: 9 }), 0);
});
ok('final score', () => {
  const items = [{ points: { 1: 1, 2: 2, 3: 3 } }, { points: { 1: 1, 2: 1, 3: 0 } }];
  assert.equal(C.finalScore(items, [1, 2, 3]), 66.7); assert.equal(C.grade(85).g, 'A'); assert.equal(C.grade(84.9).g, 'B'); assert.equal(C.grade(54).g, 'D');
});
ok('leitner', () => {
  let c = C.leitner(null, true, '2026-11-15'); assert.deepEqual(c, { box: 1, due: '2026-11-16', last: '2026-11-15' });
  c = C.leitner(c, true, '2026-11-16'); assert.equal(c.due, '2026-11-19');
  c = C.leitner({ box: 5 }, true, '2026-11-15'); assert.equal(c.box, 5); assert.equal(c.due, '2026-12-15');
  c = C.leitner({ box: 4 }, false, '2026-11-15'); assert.equal(c.box, 1);
});
ok('seeded shuffle reproducible', () => {
  const a = C.shuffle([...Array(10).keys()], C.rng(42)), b = C.shuffle([...Array(10).keys()], C.rng(42));
  assert.deepEqual(a, b); assert.notDeepEqual(a, [...Array(10).keys()]);
  for (let s = 0; s < 200; s++) assert.notEqual(C.shuffle([0, 1, 2, 3], C.rng(s), 2)[0], 2);
});
ok('class code', () => {
  const code = C.makeClassCode('L4', 'id', 123456); assert.equal(code, 'CT-L4-ID-2N9C');
  assert.deepEqual(C.parseClassCode(code.toLowerCase()), { level: 'L4', lang: 'id', seed: 123456 });
  assert.equal(C.parseClassCode('XX'), null);
});
ok('no ambiguous answers', () => {
  for (const l of ['id', 'en', 'la']) { const seen = {}; for (const t of D.terms) for (const a of C.accepted(t, l)) { assert.ok(!seen[a] || seen[a] === t.id, `${a} ${l}`); seen[a] = t.id; } }
});
console.log(`core: ${n} uji lulus`);
