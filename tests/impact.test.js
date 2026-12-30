// Who stands in a zone and who stands to gain: the counts add up, every listed place lies where the page says it does, each
// reader gets a map of his own, and what an agency reported carries its day and its page.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodeDecrees, decodeLines, shapeOf} from '../js/model.js';
import {roadState, roadsAhead, watchList, lineMargin, placeInShape, WATCH_YEARS} from '../js/ahead.js';
import {GLYPH, GROUPS, GROUP, KINDS, KIND, PUBLIC, COLLATERAL, impactOf, impactOfAll, placesOf, roundPeople, gather, opensLand} from '../js/impact.js';
import {topicOf, namedDistricts} from '../js/topics.js';
import {roleAnswer, bankLead, localLead, zonesByWho, districtSection, officialHtml, whoHtml, gainHtml, doneHtml, whoLines, pastSection, stationSection, growthHtml} from '../js/impact-panel.js';
import {checklist} from '../js/ahead-panel.js';
import {iconCode} from '../js/shell/market.js';

const json = f => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const impact = json('data/impact.json'), listed = json('data/impact-places.json'), ahead = json('data/ahead.json'), figures = json('scripts/official-figures.json').rows, cases = json('scripts/past-cases.json').rows;
const TODAY = impact.meta.builtOn, decrees = decodeDecrees(json('data/landexpropriation.json'), TODAY), lines = new Map(decodeLines(json('data/boundaries.json')).map(l => [l.id, l])), byId = new Map(decrees.map(d => [d.id, d]));
const link = new Map(ahead.links.map(([i, p, n]) => [decrees[i].id, {prev: decrees[p] || null, next: decrees[n] || null}]));
const rowOf = d => ahead.rows[d.id] || null, linkOf = d => link.get(d.id) || null, railOf = d => impact.rail[d.id] || null, lineOf = d => lines.get(d.id) || null;
const newerOf = d => { let found = null; for (let n = linkOf(d)?.next, hops = 0; n && hops < 9; n = linkOf(n)?.next, hops++) if (rowOf(n)) found = n; return found; };
const coming = roadsAhead(decrees, rowOf, TODAY, newerOf, ahead.contracts), base = {scope: decrees, lineOf, coming, rowOf, linkOf, railOf, today: TODAY, decrees};
const topics = Object.fromEntries(['branch', 'land', 'bank', 'local'].map(r => [r, topicOf(r, base)])), sum = o => Object.values(o).reduce((a, n) => a + n, 0);

test('each reader gets a map, a number and a list of his own', () => {
  const onMap = Object.fromEntries(Object.entries(topics).map(([r, t]) => [r, [...t.onMap.keys()].sort().join()]));
  assert.equal(new Set([onMap.branch, onMap.land, onMap.bank]).size, 3, 'three readers, three sets of zones');
  assert.equal(topics.local.all.length, topics.land.all.length, 'whoever answers for a district reads the decrees still within term');
  assert.ok(topics.branch.all.some(t => t.thick) && topics.branch.all.some(t => !t.thick), 'roads being built stand apart from roads not begun');
  assert.ok(topics.bank.all.some(t => !t.thick), 'a lender also sees zones past their term');
  const answers = Object.entries(topics).map(([r, t]) => roleAnswer(r, t).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  assert.equal(new Set(answers).size, 4);
  assert.match(answers[0], new RegExp(`${topics.branch.all.length} สายกำลังมา · กำลังสร้าง ${topics.branch.all.filter(t => t.thick).length}`));
  assert.equal(roleAnswer('bank', null), '', 'without a zone left there is no answer to give');
  assert.equal(topicOf('land', {...base, scope: decrees.filter(d => d.term === 'past')}), null);
});

test('a lender’s list leaves out what is settled: a road in place, a railway running, a newer decree', () => {
  const past = topics.bank.all.filter(t => !t.thick).map(t => t.d), from = `${Number(TODAY.slice(0, 4)) - WATCH_YEARS}${TODAY.slice(4)}`;
  for (const d of past) { assert.notEqual(d.term, 'within'); assert.ok(d.date >= from, d.id); assert.ok(!linkOf(d)?.next, `${d.id} was decreed again`); assert.notEqual(roadState(rowOf(d)), 'open'); assert.notEqual(railOf(d)?.state, 'open'); }
  const running = Object.entries(impact.rail).filter(([, r]) => r.state === 'open').map(([id]) => id);
  assert.ok(running.length, 'some of the railways run already');
  for (const id of running) assert.ok(watchList(decrees, rowOf, linkOf, TODAY).some(d => d.id === id) && !past.some(d => d.id === id), id);
});

test('the districts named are those of decrees within their term, each once, with its subdistricts', () => {
  const list = namedDistricts(topics.local.all.map(t => t.d));
  assert.equal(list.length, topics.local.names);
  assert.equal(new Set(list.map(x => `${x.province}|${x.district}`)).size, list.length);
  for (const x of list) { assert.ok(x.decrees.every(d => d.term === 'within'), x.district); assert.ok(x.whole || x.subs.length, x.district); }
  assert.match(districtSection({topic: topics.local, rowOf}), new RegExp(`${list.length} อำเภอ`));
});

test('every zone of every reader has its count, and every listed place lies where the page says', () => {
  const ids = new Set(Object.values(topics).flatMap(t => t.list.map(x => x.d.id)));
  for (const id of ids) assert.ok(impact.zones[id], `${id} has no count`);
  const groups = new Set(GROUPS.map(g => g.id)), kinds = new Set(KINDS.map(k => k.id));
  for (const [id, z] of Object.entries(impact.zones)) {
    assert.ok(byId.has(id) && lines.has(id), id);
    for (const g of [...Object.keys(z.in), ...Object.keys(z.edge)]) assert.ok(groups.has(g), `${id}: ${g}`);
    for (const j of z.junctions || []) { assert.ok(j.station ? j.at?.length === 2 : Number.isInteger(j.road), id); for (const k of Object.keys(j.n)) assert.ok(kinds.has(k), `${id}: ${k}`); }
    const rows = placesOf(listed, id), inside = rows.filter(p => p.where === 'in');
    if (railOf(byId.get(id))?.state === 'open') { assert.equal(rows.length + sum(z.in) + sum(z.edge), 0, `${id}: a railway that runs has stations only`); continue; }
    assert.equal(inside.length, sum(z.in), `${id}: listed inside`);
    for (const g of groups) { assert.equal(inside.filter(p => p.group === g).length, z.in[g] || 0, `${id}: ${g} inside`); if (g !== 'shop' && g !== 'food') assert.equal(rows.filter(p => p.where === 'edge' && p.group === g).length, z.edge[g] || 0, `${id}: ${g} at the edge`); }
  }
  for (const id of ['EXD-TH-0037', 'EXD-TH-0025', 'EXD-TH-0019', 'EXD-TH-0115']) {
    const shape = shapeOf(lines.get(id), 'aligned'), margin = lineMargin(lines.get(id));
    for (const p of placesOf(listed, id)) { const {inside, edge} = placeInShape(p.at, shape); if (p.where === 'in') assert.ok(inside || edge < 3, `${id}: ${p.name}`); if (p.where === 'edge') assert.ok(!inside || edge < 3, `${id}: ${p.name}`); if (p.where === 'edge') assert.ok(edge <= margin + 3, `${id}: ${p.name} is ${edge} m away`); }
  }
});

test('names on the map are names of places: no telephone number, no address of a page, nobody’s own name', () => {
  for (const [id, r] of Object.entries(listed.rows)) for (const n of r.names) { assert.ok(!/0\d[\d\- ]{7,}/.test(n), `${id}: ${n}`); assert.ok(!/https?:|www\./.test(n), `${id}: ${n}`); assert.ok(!/^(นางสาว|น\.ส\.|ด\.ช\.|ด\.ญ\.)/.test(n), `${id}: ${n}`); }
});

test('the pictograms are the family’s: the same picture for the same thing on every page', () => {
  const unknown = iconCode('no such demo'), shared = Object.keys(GLYPH).filter(name => iconCode(name) !== unknown);
  assert.ok(shared.length > 10);
  for (const name of shared) assert.equal(GLYPH[name], iconCode(name), name);
  for (const x of [...GROUPS, ...KINDS]) assert.ok(GLYPH[x.icon], x.id);
  for (const g of [...PUBLIC, ...COLLATERAL]) assert.ok(GROUP[g], g);
  assert.deepEqual(impact.past.kinds.map(k => k.id), KINDS.map(k => k.id));
});

test('what an agency reported carries its day, its page and its scope, and nothing is added to it', () => {
  assert.equal(new Set(figures.map(f => f.id)).size, figures.length);
  for (const f of figures) {
    assert.ok(byId.has(f.id), f.id);
    assert.match(f.source[1], /^https:\/\//, f.id); assert.ok(f.source[0], f.id);
    assert.match(f.asOf, /^\d{4}(-\d\d-\d\d)?$/, f.id); assert.ok(f.asOf <= TODAY, f.id);
    assert.ok(['project', 'section', 'decree', 'round'].includes(f.scope), f.id);
    assert.ok(f.plots || f.rai || f.built, `${f.id}: a row without a figure`);
    if (f.built) assert.ok(['หลัง', 'ราย', 'รายการ'].includes(f.built[1]), `${f.id}: the unit of the source`);
    const {id, access, read, ...o} = f;
    assert.deepEqual(impact.zones[id].official, o, id);
  }
  const shown = Object.entries(impact.zones).filter(([, z]) => z.official).map(([id]) => id).sort();
  assert.deepEqual(shown, figures.map(f => f.id).sort());
  const html = officialHtml({plots: 702, rai: 206, built: [117, 'หลัง'], least: ['rai'], scope: 'project', asOf: '2017-04-23', source: ['Nation TV', 'https://example.org/']}, {date: '2023-03-19'}), text = html.replace(/<[^>]+>/g, ' ');
  assert.match(text, /ที่ดิน 702 แปลง · กว่า 206 ไร่ · สิ่งปลูกสร้าง 117 หลัง/, '“over” stands only with the figure the source gives so');
  assert.match(text, /ตัวเลขก่อนประกาศฉบับนี้/, 'a figure older than the decree says so');
  assert.match(officialHtml({plots: 380, scope: 'section', asOf: '2024', source: ['a', 'https://example.org/']}, {date: '2024-06-05'}), /2567 · เฉพาะช่วง/);
});

test('a zone tells who stands in it, never that they are taken; people are in round words', () => {
  const d = byId.get('EXD-TH-0037'), html = whoHtml(d, {impact, line: lineOf(d), role: 'land', places: placesOf(listed, d.id), group: 'school'}), text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(text, new RegExp(`ราว ${roundPeople(impact.zones[d.id].people).toLocaleString('en-US')} คน`));
  assert.match(text, /ยังไม่ใช่ถูกเวนคืน/); assert.match(text, /134 หลัง/);
  assert.ok(!/ถูกเวนคืนแล้ว|จะถูกเวนคืน/.test(text));
  assert.deepEqual([0, 7, 94, 455, 7967, 49501].map(roundPeople), [0, 7, 90, 460, 8000, 50000]);
  assert.equal(whoLines(d, impact).length, 2);
  assert.equal(whoHtml(byId.get('EXD-TH-0104'), {impact, line: lineOf(byId.get('EXD-TH-0104')), role: 'bank'}), '', 'a railway that runs has nobody left to ask about');
});

test('a railway is entered at its stations, an expressway at its ramps, a road all along', () => {
  const rail = byId.get('EXD-TH-0094'), html = gainHtml(rail, {impact, row: rowOf(rail), highways: []}), stations = impact.zones[rail.id].junctions;
  assert.equal(stations.length, impact.rail[rail.id].n); assert.ok(stations.every(j => j.station && !('road' in j)));
  assert.match(html, new RegExp(`กำลังสร้าง ${stations.length} สถานี`)); assert.match(html, new RegExp(`อีก ${stations.length - 3} สถานี`)); assert.ok(!/จุดพบ ทล\./.test(html), 'a highway it crosses is no gate of a railway');
  assert.match(gainHtml(byId.get('EXD-TH-RK17076138'), {impact, row: null, highways: []}), /รอบสถานีวันนี้/);
  assert.equal(opensLand(byId.get('EXD-TH-0037'), rowOf(byId.get('EXD-TH-0037'))), false); assert.equal(opensLand(byId.get('EXD-TH-0023'), rowOf(byId.get('EXD-TH-0023'))), true);
  assert.equal(gainHtml(byId.get('EXD-TH-0115'), {impact, row: null, highways: []}), '', 'a canal brings no customers to a door');
  for (const [id, r] of Object.entries(impact.rail)) { assert.equal(byId.get(id).kind, 'rail', id); assert.ok(r.line && r.en && r.n > 0, id); const at = impact.zones[id].junctions; assert.equal(at.filter(j => j.open).length === at.length, r.state === 'open', id); }
  assert.deepEqual(checklist('branch', {rail: 'building', term: 'within'}).map(([a]) => a).filter(a => /ถนน/.test(a)), [], 'advice for a railway does not speak of a road');
});

test('the past: what gathers along a road is said with its range, and the cases with their source', () => {
  const {past} = impact;
  for (const k of [...past.kinds.flatMap(k => [k.before, k.young, k.old]), ...past.stations.kinds.flatMap(k => [k.before, k.old])]) if (k.x !== null) assert.ok(k.lo <= k.x && k.x <= k.hi, JSON.stringify(k));
  assert.ok(gather(past).every(k => k.old.lo > 1)); assert.ok(gather(past).length >= 4); assert.ok(gather(past.stations).length >= 4);
  assert.ok(past.roads.old.n > 20 && past.roads.before.n > 20);
  for (const id of Object.keys(past.open)) { const d = byId.get(id); assert.equal(roadState(rowOf(d)), 'open', id); assert.ok(opensLand(d, rowOf(d)), id); }
  assert.equal(past.cases.length, cases.length);
  for (const c of past.cases) { assert.match(c.source[2], /^https:\/\//, c.id); assert.ok(c.found[0] && c.found[1] && c.th && c.en, c.id); if (c.decree) assert.ok(past.open[c.decree], `${c.id}: its road stands among the open ones`); }
  assert.ok(past.cases.some(c => c.flat), 'a road where nothing moved is told as well');
  const page = growthHtml(impact, {nameOf: id => byId.get(id).name}), text = page.replace(/<[^>]+>/g, ' ');
  assert.match(text, /เท่าพื้นที่ห่าง 1–3 กม\./); assert.match(text, /ไม่ใช่ว่าถนนสายเดียวเป็นเหตุทั้งหมด/); assert.match(text, new RegExp(`${past.companies.faster} จาก ${past.companies.roads} สาย`));
  assert.match(doneHtml(byId.get('EXD-TH-HCBDB5B5EFB40E3'), {impact, row: rowOf(byId.get('EXD-TH-HCBDB5B5EFB40E3'))}), /JICA/);
  assert.match(pastSection(impact), /กรณีที่มีคนศึกษาไว้/); assert.match(stationSection({impact, scope: decrees}), /สถานีรถไฟที่กำลังสร้าง/);
});

test('the first finding of a lender and of a district rest on the zones they read', () => {
  const bank = bankLead({topic: topics.bank, ahead, impact, place: '', today: TODAY}).replace(/<[^>]+>/g, ' '), local = localLead({topic: topics.local, impact, place: '', today: TODAY}).replace(/<[^>]+>/g, ' ');
  assert.match(bank, new RegExp(`${ahead.renew.again} จาก ${ahead.renew.decrees}`)); assert.match(bank, new RegExp(`มี ${topics.bank.all.filter(t => !t.thick).length} เขตที่ครบอายุแล้ว`));
  const all = impactOfAll(impact, topics.local.all.map(t => t.d.id)), open = PUBLIC.reduce((s, g) => s + all.of(g).inside, 0);
  assert.match(local, new RegExp(`หน่วยงานรัฐ ${open} แห่ง`));
  assert.match(zonesByWho({topic: topics.bank, impact, role: 'bank', sort: {bank: 'home'}, rowOf, today: TODAY}), new RegExp(`${topics.bank.list.length} เขต`));
  assert.equal(impactOf(impact, 'no such decree'), null);
});
