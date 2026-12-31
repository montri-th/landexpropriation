// The published data: counts, one line per decree, map pictures inside their packs, placements inside Thailand.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {errorOf} from '../scripts/build-line-error.mjs';
import {lineMargin} from '../js/ahead.js';
import {decodeDecrees, decodeLines, decodePlaces, pathsOf, boundsOfPaths, termFinding, metres, reachOf, fallsShort, REACH_M} from '../js/model.js';

const at = f => new URL(`../${f}`, import.meta.url);
const json = f => JSON.parse(readFileSync(at(f), 'utf8'));
const data = json('data/landexpropriation.json'), raw = json('data/boundaries.json'), checks = json('data/checks.json');
const decrees = decodeDecrees(data, '2026-12-23'), lines = decodeLines(raw);
const THAILAND = [97.2, 5.5, 105.8, 20.6];
const inside = ([x, y]) => x > THAILAND[0] && x < THAILAND[2] && y > THAILAND[1] && y < THAILAND[3];

test('1,817 decrees, 651 lines, 388 sheets, and the page’s counts say so', () => {
  assert.equal(decrees.length, 1817);
  assert.equal(new Set(decrees.map(d => d.id)).size, 1817);
  assert.equal(lines.length, 651);
  assert.equal(lines.reduce((n, l) => n + l.sheets.length, 0), 388);
  const c = data.meta.counts;
  assert.deepEqual([c.decrees, c.lines, c.areas, c.sheets, c.aligned], [1817, 651, lines.filter(l => l.closed).length, 388, lines.filter(l => l.aligned).length]);
  assert.equal(c.partial, lines.filter(l => l.partial).length);
  assert.deepEqual([c.withoutSheet, lines.filter(l => !l.sheets.length).length, lines.filter(l => l.method === 'match').length], [374, 374, 374], 'only the lines added in 0.5.0 have no printed map under them');
});

test('every line belongs to one decree and the other way round', () => {
  const drawn = decrees.filter(d => d.line != null);
  assert.equal(drawn.length, 651);
  for (const d of drawn) assert.equal(lines[d.line].id, d.id);
});

test('a zone the register measures as a road zone is a road on the page, and what nobody states stays not stated', () => {
  const rows = json('data/ahead.json').rows, kinds = {};
  for (const d of decrees) { kinds[d.kind] = (kinds[d.kind] || 0) + 1; if (rows[d.id]?.type) assert.ok(['road', 'expressway'].includes(d.kind), `${d.id}: ${d.kind}`); }
  assert.deepEqual(kinds, json('data/build-report.json').kinds);
  assert.ok(kinds.other > 500, 'the rest is not guessed');
});

test('dates are dates, terms add up to their last day', () => {
  for (const d of decrees) {
    assert.match(d.date, /^\d{4}-\d{2}-\d{2}$/);
    if (d.end && d.from && d.years) assert.equal(d.end, `${Number(d.from.slice(0, 4)) + d.years}${d.from.slice(4)}`, d.id);
    if (d.end) assert.ok(d.years > 0, d.id);
  }
});

test('the first finding on 23 December 2026, and the day after when two terms end', () => {
  const f = termFinding(decrees);
  assert.deepEqual([f.count, f.provinces, f.top], [26, 20, {code: 'BKK', count: 7}]);
  assert.equal(f.next.end, '2026-12-24');
  assert.equal(termFinding(decodeDecrees(data, '2026-12-24')).count, 24);
});

test('a gazette link is a gazette link', () => {
  for (const d of decrees) if (d.pdf) assert.match(d.pdf, /^https:\/\/ratchakitcha\.soc\.go\.th\//, d.id);
  assert.ok(decrees.every(d => /^เล่ม \d+ ตอนที่ .+ หน้า \d+$/.test(d.cite)), 'every decree can be found in the gazette by volume, part and page');
  assert.equal(decrees.filter(d => !d.pdf).length, 59);
});

test('both versions of a line lie in Thailand and have the same parts', () => {
  for (const l of lines) {
    for (const v of ['draft', 'aligned']) {
      if (!l[v]) continue;
      const b = boundsOfPaths(pathsOf(l[v]));
      assert.ok(inside([b[0], b[1]]) && inside([b[2], b[3]]), `${l.id} ${v}`);
    }
    // Aligning never redraws a line: the same corners, or — where sheets were moved one by one and joined — the same length.
    if (!l.aligned) continue;
    const [a, b] = [l.draft, l.aligned].map(pathsOf), length = ps => ps.reduce((n, p) => n + p.slice(1).reduce((s, q, i) => s + metres(p[i], q), 0), 0);
    if (l.sheets.length === 1) assert.deepEqual(b.map(p => p.length), a.map(p => p.length), l.id);
    assert.ok(Math.abs(length(b) / length(a) - 1) < 0.06, `${l.id}: ${(length(b) / length(a)).toFixed(3)}`);
  }
});

test('the middle line of a strip runs inside its zone, along the length of it, and only strips have one', () => {
  const inside = ([x, y], ring) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [c, d] = ring[j]; if ((b > y) !== (d > y) && x < ((c - a) * (y - b)) / (d - b) + a) on = !on; } return on; };
  const length = path => path.slice(1).reduce((s, p, i) => s + metres(path[i], p), 0); let strips = 0, points = 0, within = 0;
  for (const l of lines) {
    const best = l.aligned || l.draft; strips += best.strips.some(Boolean);
    assert.equal(best.strips.length, best.areas.length);
    best.strips.forEach((s, i) => {
      if (!s) return;
      const [outer, ...holes] = best.areas[i], along = s.paths.reduce((m, p) => m + length(p), 0), half = best.areas[i].reduce((m, r) => m + length(r), 0) / 2;
      assert.ok(s.width > 0 && s.width <= raw.meta.middle.widestM, `${l.id}: ${s.width} m`);
      assert.ok(along > s.width && along > half * 0.44 && along < half * 1.05, `${l.id}: ${Math.round(along)} m along a strip ${s.width} m wide`);
      for (const p of s.paths.flat()) { points++; within += inside(p, outer) && !holes.some(h => inside(p, h)); }
    });
  }
  assert.equal(strips, 431);
  assert.ok(within / points > 0.995, `${within} of ${points} points lie inside`);
});

test('every sheet’s picture is a WebP inside its pack, and packs hold nothing else', () => {
  const packs = readdirSync(at('data/maps')).sort();
  assert.equal(packs.length, raw.meta.packs);
  const used = new Map(packs.map(p => [p, 0])), bytes = new Map(packs.map(p => [p, readFileSync(at(`data/maps/${p}`))]));
  for (const l of lines) for (const s of l.sheets) {
    const name = `${String(s.pack).padStart(2, '0')}.bin`, b = bytes.get(name).subarray(s.offset, s.offset + s.length);
    assert.equal(b.length, s.length, l.id);
    assert.equal(b.subarray(0, 4).toString() + b.subarray(8, 12).toString(), 'RIFFWEBP', l.id);
    assert.ok(s.width <= 2048 && s.height <= 2048, `${l.id}: ${s.width}×${s.height}`);
    used.set(name, used.get(name) + s.length);
    for (const c of [s.corners, s.alignedCorners]) if (c) assert.ok(c.every(inside), l.id);
    assert.ok(s.read === null || s.read >= 0);
    assert.equal(s.read === null, s.evidence === null, `${l.id}: a sheet without evidence has no reading`);
  }
  for (const [name, n] of used) assert.equal(n, statSync(at(`data/maps/${name}`)).size, name);
});

test('the line lies on its own printed map', () => {
  let out = 0;
  for (const l of lines) {
    if (!l.sheets.length) continue;
    const boxes = l.sheets.map(s => boundsOfPaths([s.corners])), pts = pathsOf(l.draft).flat();
    const miss = pts.filter(([x, y]) => !boxes.some(b => x >= b[0] - 0.002 && x <= b[2] + 0.002 && y >= b[1] - 0.002 && y <= b[3] + 0.002)).length;
    if (miss / pts.length > 0.05) out++;
  }
  assert.equal(out, 0);
});

test('the comparison of methods counts the sheets that are in the data', () => {
  const y = data.meta.yardstick, n = {agency: [0, 0, 0], grid: [0, 0, 0], roads: [0, 0, 0], bearing: [0, 0, 0]};
  for (const l of lines) { if (l.method === 'match') continue; n[l.method][0]++; for (const s of l.sheets) { n[l.method][1]++; if (s.read !== null) n[l.method][2]++; } }
  for (const k of Object.keys(n)) {
    assert.deepEqual([y[k].decrees, y[k].sheets, y[k].read], n[k], k);
    assert.equal(y.dots[k].length, n[k][2], k);
    assert.equal(y[k].over100, y.dots[k].filter(v => v[0] > 100).length, k);
  }
  const points = lines.filter(l => l.method === 'roads' && l.checks[1] !== null);
  assert.deepEqual([y.points.read, y.points.dots.length, y.points.over100], [points.length, points.length, points.filter(l => l.checks[1] > 100).length]);
  assert.equal(y.leftDots.length, y.aligned.tested);
  assert.equal(y.aligned.sheets, lines.flatMap(l => l.sheets).filter(s => s.alignedCorners).length);
});

test('lines placed by the directions of the roads say who accepted them, and what the road in the zone read before it helped', () => {
  const y = data.meta.yardstick.bearing, rows = lines.filter(l => l.method === 'bearing'), by = {program: 0, eye: 0, hand: 0};
  assert.deepEqual([rows.length, y.tried], [39, 40]);
  for (const l of lines) assert.equal(Boolean(l.zone), ['bearing', 'match'].includes(l.method), l.id);
  for (const l of rows) {
    by[l.zone.by]++;
    assert.ok(!l.aligned && l.checks.every(c => c === null) && l.gridfit === null, `${l.id}: one version, no grid and no check points`);
    assert.equal(l.offBy, l.read === null ? '' : 'zone', l.id);
    assert.equal(l.zone.lead === null, l.zone.by === 'hand', `${l.id}: a place found by hand has no runner-up`);
    if (l.zone.by === 'program') assert.ok(l.zone.lead >= 1.4, `${l.id}: ${l.zone.lead}`);
    // The road that helped the fit is reported before and after; a road that did not help is reported once.
    assert.equal(l.zone.after !== null, Boolean(l.zone.used), l.id);
    if (l.zone.used) assert.ok(l.read !== null && l.zone.after >= 0 && l.zone.after <= y.after.max, l.id);
    for (const s of l.sheets) assert.ok(s.evidence === null || s.evidence === 'zone', l.id);
  }
  assert.deepEqual(by, y.by);
  assert.deepEqual(rows.filter(l => !l.closed).map(l => l.id), ['EXD-TH-HF82BBDDFA1F696'], 'every zone is an area but one, drawn on the map as a net of canals');
  assert.deepEqual([y.decoys > 300, y.decoysPassed, y.unseenPassed === y.unseenRight], [true, 0, true], 'no wrong area was ever accepted');
});

test('lines placed on several kinds of evidence say which, who accepted them, and claim no more than was measured', () => {
  const y = data.meta.yardstick.match, rows = lines.filter(l => l.method === 'match'), by = {program: 0, look: 0, junctions: 0}, first = lines.findIndex(l => l.method === 'match');
  assert.equal(rows.length, y.decrees);
  assert.ok(lines.slice(0, first).every(l => l.sheets.length) && lines.slice(first).every(l => l.method === 'match'), 'added after the lines that were there');
  for (const l of rows) {
    by[l.zone.by]++;
    assert.ok(!l.aligned && !l.at2 && !l.partial && l.checks.every(c => c === null) && l.gridfit === null, `${l.id}: one version, whole, no check points`);
    assert.ok(l.zone.seen.length >= (l.zone.by === 'junctions' ? 1 : 2), `${l.id}: at least two kinds of evidence, or two named junctions`);
    assert.ok(/^\d+$/.test(l.pdf), `${l.id}: the page of the map in the gazette’s file`);
    if (l.closed) assert.equal(l.read !== null && l.zone.margin !== null, false, `${l.id}: a road reading or a margin from the map’s own scale, never both`);
    assert.ok(l.zone.after === null || l.read !== null, l.id);
  }
  assert.deepEqual(by, y.by);
  const read = rows.filter(l => l.read !== null).map(l => l.read).sort((a, b) => a - b);
  assert.deepEqual([y.read, data.meta.yardstick.dots.match.length, y.max, y.over100], [read.length, read.length, read.at(-1), read.filter(v => v > 100).length]);
  assert.equal(rows.filter(l => !l.closed).length, 1, 'one centre line, the rest areas');
});

test('check points belong to drawn decrees', () => {
  const ids = new Set(lines.map(l => l.id));
  for (const [id, rows] of Object.entries(checks.rows)) { assert.ok(ids.has(id), id); for (const r of rows) assert.ok(inside(r) && inside(r.slice(2)) && [0, 1].includes(r[4]), id); }
});

test('no private link, path or tool name in what is published', () => {
  const bad = /docs\.google\.com|drive\.google\.com|googleusercontent|chatgpt|openai|\/home\/|\/mnt\/|\/Users\//i;
  for (const f of ['data/landexpropriation.json', 'data/checks.json', 'data/build-report.json', 'data/trend/expropriation-decrees.json', 'index.html', 'README.md', 'AGENTS.md', 'DATA_METHOD.md', 'PRODUCT_STATEMENT.md', 'design-intent.json', 'handoff/product-brief.json']) assert.doesNotMatch(readFileSync(at(f), 'utf8'), bad, f);
});

test('named subdistricts: every list belongs to a drawn decree, its counts agree with the line, the two versions agree', () => {
  const places = json('data/places.json');
  assert.equal(places.meta.reachM, REACH_M);
  assert.equal(places.meta.license, 'CC BY 4.0');
  const byId = new Map(lines.map(l => [l.id, l]));
  assert.equal(Object.keys(places.rows).length, lines.filter(l => l.named).length);
  for (const [id, row] of Object.entries(places.rows)) {
    const line = byId.get(id), list = decodePlaces(places, id);
    assert.ok(line, id);
    assert.equal(new Set(row.map(r => r[0])).size, row.length, `${id}: a subdistrict listed twice`);
    assert.deepEqual(line.named, [row.length, row.filter(r => r[1] <= REACH_M).length, line.aligned ? row.filter(r => r[2] <= REACH_M).length : null], id);
    for (const p of list) {
      assert.match(p.code, /^\d{6}$/);
      assert.ok(p.name && inside(p.at), `${id} ${p.name}`);
      assert.ok(p.rings.length && p.rings.every(r => r.length >= 4 && r.every(inside)), `${id} ${p.name}: frame`);
    }
  }
  const y = data.meta.yardstick.places, short = lines.filter(l => fallsShort(l));
  assert.deepEqual([y.best.n, y.best.short], [440, short.length]);
  assert.equal(short.length, 36);
});

test('the map whose printed latitudes are wrong: 19.5 km between its two places, and only the corrected one reaches its subdistrict', () => {
  const line = lines.find(l => l.id === 'EXD-TH-0354');
  assert.ok(line.note?.[0].includes('ลิปดา') && line.note[1].includes('minutes'));
  const d = metres(line.at, line.at2);
  assert.ok(d > 19000 && d < 20000, String(d));
  assert.deepEqual([reachOf(line, 'draft').reached, reachOf(line, 'aligned').reached, reachOf(line).named], [0, 1, 1]);
});

test('the error of every line stands beside the way it was read; what was not read is empty, never zero (0.5.2)', () => {
  const doc = json('data/line-error.json'), at = Object.fromEntries(doc.cols.map((c, i) => [c, i])), byId = new Map(lines.map(l => [l.id, l]));
  assert.equal(doc.schema, 'citymeter-line-error/1'); assert.equal(doc.rows.length, lines.length); assert.deepEqual(doc.rows, lines.map(errorOf));
  for (const r of doc.rows) {
    const line = byId.get(r[at.id]), [by, middle, high] = [r[at.by], r[at.middle], r[at.high]];
    assert.equal(r[at.allow], lineMargin(line), line.id); assert.equal(Number.isFinite(r[at.moved]), Boolean(line.aligned) && Number.isFinite(line.moved), line.id);
    if (!by) { assert.deepEqual([middle, high, r[at.readings]], [null, null, 0], line.id); continue; }
    assert.ok(doc.ways[by] && high >= 0, line.id); if (by === 'dot') assert.equal(middle, null, line.id); else assert.ok(middle >= 0 && (by === 'road' || middle <= high), line.id);
    if (by === 'ink') assert.ok(r[at.readings] >= 1 && r[at.readings] <= r[at.of] && high === Math.max(...line.sheets.map(s => s.read ?? 0)), line.id);
  }
});

test('what was looked up of the decrees within their term: a case not found is never “none”, news without an order says so, a name of our own is marked (0.5.2)', () => {
  const notes = json('data/decree-notes.json'), told = decodeDecrees(data, '2026-12-31', notes), within = told.filter(d => d.term === 'within');
  assert.equal(notes.schema, 'citymeter-decree-notes/1'); assert.deepEqual(Object.keys(notes.rows).sort(), within.map(d => d.id).sort(), 'one for each decree within its term on the day it was looked up');
  assert.equal(told.filter(d => d.note).length, within.length); assert.ok(decrees.every(d => d.note === null));
  for (const [id, n] of Object.entries(notes.rows)) {
    const [name, kind, source] = n.name; assert.ok(name.length > 8 && name.length <= 110 && !/[ก-๙]/.test(name), id); assert.ok(['agency', 'media', 'translated'].includes(kind), id); if (kind !== 'translated') assert.match(source, /^https?:\/\//, id);
    assert.ok(['none_found', 'filed', 'suspended', 'upheld', 'annulled', 'news_only'].includes(n.case.status), id); assert.match(n.on, /^\d{4}-\d\d-\d\d$/);
    assert.equal(Boolean(n.case.said), n.case.status !== 'none_found', id); if (n.case.said) { assert.match(n.case.said.th, /ยังไม่พบว่าศาลรับฟ้องหรือมีคำสั่ง|เลขคดี/, id); assert.doesNotMatch(n.case.said.en, /[ก-๙]/); assert.match(n.case.url, /^https?:/); }
    assert.doesNotMatch(JSON.stringify(n), /นาย|นางสาว|นาง[^เ]/, `${id}: nobody is named`);
  }
  assert.equal(new Set(Object.values(notes.rows).map(n => n.name[0])).size, within.length);
});
